"""Serve the theatre and its read-only local Codex project list."""
import argparse
import json
import os
import sqlite3
import subprocess
import sys
from contextlib import closing
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID


ROOT = Path(__file__).resolve().parents[1]
CATALOG = "projects.local.json"


def writer_is_active(path):
    """A crashed writer releases its OS lock even if its last turn is still open."""
    try:
        with path.open("rb", buffering=0) as lock:
            if os.name == "nt":
                # Windows refuses reads from the byte range locked by Codex.
                try:
                    lock.read(1)
                except PermissionError:
                    return True
            else:
                import fcntl
                try:
                    fcntl.flock(lock, fcntl.LOCK_SH | fcntl.LOCK_NB)
                except BlockingIOError:
                    return True
    except FileNotFoundError:
        pass
    return False


def working_threads(home):
    locks = home / "thread-writer-locks"
    if not locks.is_dir():
        return None
    try:
        history = (home / "thread_history_1.sqlite").resolve().as_uri()
        with closing(sqlite3.connect(history + "?mode=ro", uri=True, timeout=1)) as db:
            turns = db.execute("""
                SELECT t.thread_id FROM thread_turns t
                WHERE t.status = 'inProgress' AND t.completed_at IS NULL AND NOT EXISTS (
                    SELECT 1 FROM thread_turns newer WHERE newer.thread_id = t.thread_id
                    AND newer.rollout_ordinal > t.rollout_ordinal)
            """)
            return {tid for (tid,) in turns if writer_is_active(locks / (tid + ".lock"))}
    except (OSError, sqlite3.Error):
        return None


def project_catalog(*, live=False):
    home = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")
    database = home / "state_5.sqlite"
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True, timeout=1)) as db:
        # Older chats often carry only a working directory, including the Windows long-path prefix.
        def path_key(value):
            return os.path.normcase(os.path.normpath((value or "").removeprefix("\\\\?\\")))

        db.create_function("path_key", 1, path_key, deterministic=True)
        working = working_threads(home) if live else None
        db.create_function("is_working", 1, lambda tid: working is not None and tid in working)
        rows = list(db.execute("""
            WITH chats AS (
                SELECT p.id, p.name, p.position, t.id AS chat,
                    ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY t.updated_at DESC, t.id DESC) AS recency,
                    MAX(is_working(t.id)) OVER (PARTITION BY p.id) AS working
                FROM projects p LEFT JOIN threads t
                    ON t.archived = 0 AND (t.project_id = p.id OR
                        (t.project_id IS NULL AND EXISTS (
                            SELECT 1 FROM project_roots r WHERE r.project_id = p.id
                            AND path_key(r.path) = path_key(t.cwd))))
            )
            SELECT id, name, chat, working FROM chats WHERE recency = 1 ORDER BY position, id
        """))
    # Use the display name from the local chat index. The database title can contain the initial prompt.
    wanted = {chat for _, _, chat, _ in rows if chat}
    names = {}
    index = home / "session_index.jsonl"
    if wanted and index.is_file():
        with index.open(encoding="utf-8") as stream:
            for line in stream:
                try:
                    entry = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if entry.get("id") in wanted and entry.get("thread_name"):
                    names[entry["id"]] = entry["thread_name"]
    return [{"id": key, "name": name, "recent": names.get(chat, ""), "chatId": chat,
             "working": bool(active) if working is not None else None}
            for key, name, chat, active in rows]


def open_local_chat(chat_id):
    url = "codex://threads/" + str(UUID(chat_id))
    if os.name == "nt":
        os.startfile(url)
    else:
        subprocess.run(["open" if sys.platform == "darwin" else "xdg-open", url],
                       check=True, timeout=5)


class StageHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        if urlsplit(self.path).path != "/" + CATALOG:
            return super().do_GET()
        if self.headers.get("Host", "").split(":")[0] not in {"127.0.0.1", "localhost"}:
            return self.send_error(403)
        try:
            data = json.dumps(project_catalog(live=True), ensure_ascii=False).encode("utf-8")
        except (OSError, sqlite3.Error):
            return self.send_error(503, "Local Codex projects unavailable")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Codex-Stage", "local")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if self.path != "/open-chat":
            return self.send_error(404)
        port = self.server.server_port
        host = self.headers.get("Host", "")
        if host not in {f"localhost:{port}", f"127.0.0.1:{port}"} or self.headers.get("Origin") != "http://" + host:
            return self.send_error(403)
        if self.headers.get_content_type() != "application/json":
            return self.send_error(415)
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= 2048:
                return self.send_error(400)
            selection = json.loads(self.rfile.read(length))
            if not isinstance(selection, dict) or not isinstance(selection.get("chatId"), str):
                return self.send_error(400)
            project = next((p for p in project_catalog() if p["id"] == selection.get("projectId")), None)
            if not project or not project["chatId"] or project["chatId"] != selection["chatId"]:
                return self.send_error(409)
            open_local_chat(project["chatId"])
        except (ValueError, TypeError):
            return self.send_error(400)
        except (OSError, sqlite3.Error, subprocess.SubprocessError):
            return self.send_error(503)
        self.send_response(204)
        self.end_headers()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8013)
    parser.add_argument("--snapshot", action="store_true", help="Export the catalog for a local static server")
    args = parser.parse_args()
    if args.snapshot:
        output = ROOT / CATALOG
        temporary = output.with_suffix(".tmp")
        temporary.write_text(json.dumps(project_catalog(), ensure_ascii=False, indent=2), encoding="utf-8")
        temporary.replace(output)
    else:
        ThreadingHTTPServer(("127.0.0.1", args.port), StageHandler).serve_forever()
