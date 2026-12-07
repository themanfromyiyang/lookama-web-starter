import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from tools.stage_server import project_catalog


class StageActivityTest(unittest.TestCase):
    def test_activity_follows_the_live_turn_in_any_project_chat(self):
        with tempfile.TemporaryDirectory() as temporary, patch.dict(os.environ, CODEX_HOME=temporary):
            home = Path(temporary)
            with closing(sqlite3.connect(home / "state_5.sqlite")) as db:
                db.executescript("""
                    CREATE TABLE projects(id, name, position);
                    CREATE TABLE threads(id, project_id, archived, updated_at, cwd);
                    CREATE TABLE project_roots(project_id, path);
                    INSERT INTO projects VALUES ('p', 'Stage', 1), ('q', 'Lights', 2);
                    INSERT INTO project_roots VALUES ('p', '/stage');
                    INSERT INTO threads VALUES ('recent', 'p', 0, 10, '/stage'),
                        ('older', NULL, 0, 2, '/stage'), ('closed', 'q', 0, 1, '/lights');
                """)
            history = home / "thread_history_1.sqlite"
            with closing(sqlite3.connect(history)) as db:
                db.executescript("""
                    CREATE TABLE thread_turns(thread_id, rollout_ordinal, status, completed_at);
                    INSERT INTO thread_turns VALUES ('older', 1, 'inProgress', NULL),
                        ('closed', 1, 'inProgress', NULL), ('closed', 2, 'completed', 8);
                """)
            locks = home / "thread-writer-locks"
            locks.mkdir()
            with (locks / "older.lock").open("w+b") as writer:
                if os.name == "nt":
                    import msvcrt
                    msvcrt.locking(writer.fileno(), msvcrt.LK_NBLCK, 1)
                else:
                    import fcntl
                    fcntl.flock(writer, fcntl.LOCK_EX)
                placed, idle = project_catalog(live=True)
                self.assertEqual(placed["chatId"], "recent")
                self.assertTrue(placed["working"])
                self.assertFalse(idle["working"])
                with closing(sqlite3.connect(history)) as db:
                    db.execute("UPDATE thread_turns SET status='completed', completed_at=9 WHERE thread_id='older'")
                    db.commit()
                    self.assertFalse(project_catalog(live=True)[0]["working"])
                    db.execute("INSERT INTO thread_turns VALUES ('older', 2, 'inProgress', NULL)")
                    db.commit()
                    self.assertTrue(project_catalog(live=True)[0]["working"])
            self.assertFalse(project_catalog(live=True)[0]["working"])
            self.assertIsNone(project_catalog()[0]["working"])
            history.unlink()
            self.assertIsNone(project_catalog(live=True)[0]["working"])
