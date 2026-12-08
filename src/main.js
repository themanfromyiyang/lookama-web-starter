import { Camera, faceGaze } from './camera.js'
import { avatarLayout, drawAvatar, loadAvatar } from './avatars.js'
import { drawEyes, style, twoEyes } from './eyes.js'
import { Look } from './look.js'
import { Encounter } from './contact.js'
import { ProjectStage, drawProjectFeedback, drawProjectProps, pointingCursor, validCapacity } from './projects.js'
import { actorPose, drawHands, drawLimbs, glassRipple, paintRoom, roomProjection } from './theatre.js'
import { drawSweat, workGesture } from './work-motion.js'
import { between, clamp, matrix, pt } from './math.js'

const canvas = document.getElementById('stage')
const ctx = canvas.getContext('2d')
const cameraButton = document.getElementById('camera')
const calibrateButton = document.getElementById('calibrate')
const previewButton = document.getElementById('preview')
const status = document.getElementById('status')

const camera = new Camera()
const look = new Look()
const mouse = { point: null }
let showPreview = false
let cameraOffset = pt()
const avatars = new Map()
const avatarPicker = document.getElementById('avatars')
let avatar = null

async function selectAvatar(input) {
  const id = input.value
  if (id === 'eyes') {
    avatar = null
    return
  }
  if (!avatars.has(id)) avatars.set(id, loadAvatar(id))
  try {
    const loaded = await avatars.get(id)
    if (input.checked) avatar = loaded
  } catch {
    avatars.delete(id)
    if (input.checked) {
      avatarPicker.querySelector('[value="eyes"]').checked = true
      avatar = null
      status.textContent = '形象加载失败，已切换为仅眼睛。'
    }
  }
}

avatarPicker.addEventListener('change', e => selectAvatar(e.target))
selectAvatar(avatarPicker.querySelector(':checked'))


const encounter = new Encounter()
const projects = new ProjectStage()
const projectPicker = document.getElementById('projectPicker')
const projectNote = document.getElementById('projectNote')
const projectList = document.getElementById('projectList')
const capacityInput = document.getElementById('propCapacity')
const visitButton = document.getElementById('visitProject')
const preferenceKey = 'lookama.stage.projects.v1'
let catalog = []
let chosenIds = null
let capacity = 3
try {
  const saved = JSON.parse(localStorage.getItem(preferenceKey))
  if (Array.isArray(saved?.ids)) chosenIds = new Set(saved.ids)
  if (validCapacity(saved?.capacity)) capacity = saved.capacity
} catch { /* Settings still work when browser storage is unavailable. */ }
capacityInput.value = capacity
let propTargets = []
let catalogKey = null
let liveCatalog = false
let openingChat = false
let nextChatClick = 0
let feedbackTimer
const chatFeedback = document.getElementById('chatFeedback')

function showChatFeedback(message) {
  clearTimeout(feedbackTimer)
  chatFeedback.textContent = message
  feedbackTimer = setTimeout(() => { chatFeedback.textContent = '' }, 4000)
}

async function openProjectChat(project, t) {
  if (openingChat || t < nextChatClick) return
  nextChatClick = t + 1
  if (!liveCatalog) return showChatFeedback('当前页面仅供预览，请通过新版本机舞台服务打开对话。')
  if (!project.chatId) return showChatFeedback('这个项目还没有可打开的对话。')
  openingChat = true
  try {
    const response = await fetch('./open-chat', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({projectId:project.id, chatId:project.chatId})
    })
    if (response.status === 409) showChatFeedback('项目的最近对话已变更，请等项目刷新后再点一次。')
    else if (response.status === 204) showChatFeedback('正在 Codex 中打开 · ' + (project.recent || project.name))
    else showChatFeedback('未能打开对话，请检查本机舞台服务和 Codex。')
  } catch {
    showChatFeedback('无法连接本机舞台服务。')
  } finally { openingChat = false }
}

function savePreferences() {
  try {
    localStorage.setItem(preferenceKey, JSON.stringify({ids:chosenIds && [...chosenIds], capacity}))
  } catch { showChatFeedback('浏览器未能保存设置，本次选择仍然有效。') }
}

function updatePlacedProjects() {
  const visible = chosenIds ? catalog.filter(p => chosenIds.has(p.id)) : catalog
  projects.setProjects(visible, performance.now()/1000, capacity)
  const previous = projectPicker.value
  projectPicker.replaceChildren(...visible.map(p => new Option(p.name, p.id)))
  if (visible.some(p => p.id === previous)) projectPicker.value = previous
  projectPicker.disabled = visitButton.disabled = !visible.length
}

function updateProjectNote() {
  if (!catalog.length) projectNote.textContent = 'Codex 中暂无本机项目。'
  else if (!projects.projects.length) projectNote.textContent = '勾选项目即可将道具放上舞台。'
  else if (!liveCatalog) projectNote.textContent = '静态预览 · 连接本机舞台服务可显示工作状态。'
  else if (catalog.some(p => p.working == null)) projectNote.textContent = '暂时无法读取 Codex 工作状态。'
  else projectNote.textContent = '绿色光圈表示 Codex 正在处理该项目的任务。'
}

function applyCatalog(list) {
  const changed = list.length !== catalog.length ||
    list.some((p,i) => p.id !== catalog[i].id || p.name !== catalog[i].name)
  catalog = list
  if (changed) {
    projectList.replaceChildren(...list.map(p => {
      const row = document.createElement('label')
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.value = p.id
      input.checked = !chosenIds || chosenIds.has(p.id)
      const name = document.createElement('span')
      name.textContent = p.name
      row.append(input, name, document.createElement('small'))
      return row
    }))
  }
  list.forEach((p,i) => {
    projectList.children[i].lastElementChild.textContent = p.working ? '工作中' : ''
  })
  updatePlacedProjects()
}

projectList.addEventListener('change', event => {
  chosenIds ??= new Set(catalog.map(p => p.id))
  if (event.target.checked) chosenIds.add(event.target.value)
  else chosenIds.delete(event.target.value)
  savePreferences()
  updatePlacedProjects()
  updateProjectNote()
})
capacityInput.addEventListener('change', () => {
  if (validCapacity(capacityInput.valueAsNumber)) {
    capacity = capacityInput.valueAsNumber
    savePreferences()
    updatePlacedProjects()
  }
  capacityInput.value = capacity
})

async function refreshProjects() {
  try {
    const response = await fetch('./projects.local.json', {cache:'no-store'})
    if (!response.ok) throw new Error('catalog')
    const list = await response.json()
    if (!Array.isArray(list)) throw new Error('catalog')
    liveCatalog = response.headers.get('X-Codex-Stage') === 'local'
    const items = list.filter(p => typeof p?.id === 'string' && typeof p.name === 'string' && p.name)
      .map(p => ({...p, working:liveCatalog && typeof p.working === 'boolean' ? p.working : null}))
    const key = JSON.stringify(items)
    if (key !== catalogKey) {
      applyCatalog(items)
      catalogKey = key
    }
    updateProjectNote()
  } catch {
    liveCatalog = false
    if (catalogKey !== null) applyCatalog(catalog.map(p => ({...p, working:null})))
    catalogKey = null
    projectNote.textContent = catalog.length ? '同步暂时中断，工作状态未知。' : '项目尚未连接，请使用本机项目舞台服务。'
  } finally {
    setTimeout(refreshProjects,liveCatalog ? 3000 : 15000)
  }
}
refreshProjects()
visitButton.addEventListener('click', () => {
  projects.visit(projectPicker.value,performance.now()/1000)
  settings.close()
})
const settings = document.getElementById('settings')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const scenery = document.createElement('canvas')
const room = scenery.getContext('2d')
let w = 1, h = 1, dpr = 1
let view = pt(), previousTime = 0, paintedView = null

function localPoint(event) {
  const rect = canvas.getBoundingClientRect()
  return pt(event.clientX - rect.left, event.clientY - rect.top)
}

function openSettings() {
  if (!settings.open) {
    settings.showModal()
    avatarPicker.querySelector(':checked').focus()
  }
}

canvas.addEventListener('contextmenu', event => {
  event.preventDefault()
  openSettings()
})
document.addEventListener('keydown', event => {
  if (event.key.toLowerCase() !== 's' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
  event.preventDefault()
  if (settings.open) settings.close()
  else openSettings()
})
let pressedBackdrop = false
function outsideSettings(event) {
  if (event.target !== settings) return
  const rect = settings.getBoundingClientRect()
  return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom
}
settings.addEventListener('pointerdown', event => { pressedBackdrop = outsideSettings(event) })
settings.addEventListener('click', event => {
  if (pressedBackdrop && outsideSettings(event)) settings.close()
  pressedBackdrop = false
})
settings.addEventListener('close', () => {
  pressedBackdrop = false
  showPreview = false
  previewButton.textContent = '显示画面'
})

let pressStart = null, pressTimer
function cancelPress() {
  clearTimeout(pressTimer)
  pressStart = null
}
canvas.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'touch') return
  pressStart = localPoint(event)
  pressTimer = setTimeout(openSettings, 600)
})
canvas.addEventListener('pointermove', event => {
  mouse.point = localPoint(event)
  if (pressStart && Math.hypot(mouse.point.x - pressStart.x, mouse.point.y - pressStart.y) > 10) cancelPress()
})
canvas.addEventListener('pointerup', cancelPress)
canvas.addEventListener('pointercancel', cancelPress)
canvas.addEventListener('pointerleave', () => { mouse.point = null })
canvas.addEventListener('pointercancel', () => { mouse.point = null })
canvas.addEventListener('pointerup', event => { if (event.pointerType === 'touch') mouse.point = null })
canvas.addEventListener('click', event => {
  if (settings.open) return
  if (event.detail === 0) return encounter.knock(pt(.5,.5), performance.now()/1000)
  const p = localPoint(event)
  const prop = projects.hit(propTargets,p)
  if (prop) return projects.choose(prop,performance.now()/1000)
  encounter.knock(pt(clamp(p.x/w),clamp(p.y/h)),performance.now()/1000)
})
canvas.addEventListener('keydown', event => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    if (!event.repeat) encounter.knock(pt(.5,.5),performance.now()/1000)
  }
})

function stopCamera() {
  camera.stop()
  cameraOffset = pt()
  showPreview = false
  calibrateButton.hidden = previewButton.hidden = true
  calibrateButton.disabled = true
  cameraButton.textContent = '开启摄像头'
  previewButton.textContent = '显示画面'
  status.textContent = ''
}

cameraButton.addEventListener('click', async () => {
  if (camera.running) return stopCamera()
  cameraButton.disabled = true
  status.textContent = '正在启动摄像头…'
  try {
    await camera.start()
    camera.video.srcObject.getVideoTracks()[0].addEventListener('ended', stopCamera, {once:true})
    calibrateButton.hidden = previewButton.hidden = false
    cameraButton.textContent = '关闭摄像头'
    status.textContent = ''
  } catch (error) {
    status.textContent = error.name === 'NotAllowedError' ? '摄像头权限未开启，仍可轻敲玻璃互动。' : '摄像头未能启动，仍可轻敲玻璃互动。'
  } finally { cameraButton.disabled = false }
})

calibrateButton.addEventListener('click', () => {
  const viewer = camera.faces[0]?.viewer
  if (viewer) {
    cameraOffset = pt(viewer.x, viewer.y)
    status.textContent = '已设为正前方'
  }
})
previewButton.addEventListener('click', () => {
  showPreview = !showPreview
  previewButton.textContent = showPreview ? '隐藏画面' : '显示画面'
})
window.addEventListener('pagehide', stopCamera)

function resize() {
  w = canvas.clientWidth
  h = canvas.clientHeight
  dpr = Math.min(devicePixelRatio || 1, 2)
  for (const surface of [canvas,scenery]) {
    surface.width = Math.max(1, Math.round(w*dpr))
    surface.height = Math.max(1, Math.round(h*dpr))
  }
  ctx.setTransform(dpr,0,0,dpr,0,0)
  room.setTransform(dpr,0,0,dpr,0,0)
  paintedView = null
}
new ResizeObserver(resize).observe(canvas)
resize()

function lookToward(point,stage) {
  const dx = point.x - stage.x, dy = point.y - stage.y
  const k = .95 / Math.max(Math.hypot(dx,dy), 125 * stage.a, 30)
  return pt(dx*k,dy*k)
}

function frame(now) {
  const t = now/1000, dt = clamp(t-previousTime,0,.1)
  previousTime = t
  let faces = []
  try { faces = camera.detect(now) } catch {
    stopCamera()
    status.textContent = '摄像头跟踪已中断，仍可轻敲玻璃互动。'
  }
  const viewer = faces[0]?.viewer
  const fixation = viewer && {x:viewer.x-cameraOffset.x, y:viewer.y-cameraOffset.y, z:viewer.z}
  const aim = fixation ? faceGaze(fixation, camera.video.videoWidth / camera.video.videoHeight) : null
  calibrateButton.disabled = !viewer
  if (settings.open && camera.running && camera.handError && !status.textContent) status.textContent = '手势跟踪不可用'
  const targetView = aim ? pt(clamp(aim.x*1.8,-1,1),clamp(aim.y*2,-1,1)) :
    mouse.point ? pt((mouse.point.x/w-.5)*.65,(mouse.point.y/h-.5)*.55) : pt()
  view = between(view,reducedMotion.matches ? pt() : targetView,1-Math.exp(-dt*7))
  // 微小的检测噪声不需要重绘整座剧场。
  const key = pt(Math.round(view.x*w*.18), Math.round(view.y*h*.13))
  const project = roomProjection(w,h,view)
  if (!paintedView || key.x!==paintedView.x || key.y!==paintedView.y) {
    paintRoom(room,w,h,project)
    paintedView = key
  }
  ctx.drawImage(scenery,0,0,w,h)
  propTargets = projects.targets(project,w,h)
  const finger = !settings.open && camera.finger && now-camera.handTime<300 ?
    pointingCursor(camera.finger,w,h) : null
  const oldPage = projects.page
  const previousSelection = projects.selected
  projects.pointAt(projects.hit(propTargets,finger),t)
  if (projects.page!==oldPage) propTargets=projects.targets(project,w,h)
  if (!settings.open && (camera.indexClick || camera.knock)) {
    const target = camera.indexClick && projects.hit(propTargets, pointingCursor(camera.indexClick,w,h))
    const clicked = camera.indexClick && previousSelection === projects.selected && projects.clickedProject(target, t)
    if (clicked) void openProjectChat(clicked, t)
    else if (camera.knock) encounter.knock(camera.knock, t)
  }
  encounter.update(camera.palm,t,dt)
  const reduced = reducedMotion.matches
  const interacting = encounter.phase !== 'idle'
  const pageBeforeWork = projects.page
  projects.updateWork(t,w,h,reduced,settings.open || interacting || Boolean(finger && projects.candidate))
  projects.advance(t,reduced)
  if (projects.page !== pageBeforeWork) propTargets = projects.targets(project,w,h)
  const pose = actorPose(w,h,project,encounter,t,reduced,projects)
  const station = propTargets.find(p => p.item && p.id === projects.jobId)
  const elapsed = projects.workSince === null ? 0 : t-projects.workSince
  const work = station && projects.workSince !== null && !interacting
    ? workGesture(station.shape,reduced ? 0 : elapsed) : null
  const facing = station && station.x < pose.x ? -1 : 1
  if (work) {
    pose.x += facing*pose.size*(.052+.012*work.beat)
    pose.y += pose.size*(.052+.018*work.beat)
  }
  const portrait = avatar && avatarLayout(w,h,avatar,pose)
  const stage = portrait?.stage ?? matrix(pose.x,pose.y,pose.size/345)
  const contact = pt(encounter.point.x*w,encounter.point.y*h)
  const watchingHand = encounter.phase==='approach' || encounter.phase==='touch'
  const destination = propTargets.find(p=>p.id===projects.selected)
  const gazeTarget = watchingHand ? lookToward(contact,stage) :
    station && !interacting ? lookToward(work?.tip ?? station,stage) :
    destination && (projects.stride > 0 || !aim) ? lookToward(destination,stage) :
    aim ?? (mouse.point ? lookToward(mouse.point,stage) : pt())
  const gaze = look.update(gazeTarget,t)
  const color = avatar?.layers.find(layer=>layer.fill)?.fill ?? '#ded5c5'
  const actorZ=projects.position.z+(.09-projects.position.z)*encounter.progress
  const hover=projects.hit(propTargets,mouse.point)
  drawProjectProps(ctx,propTargets.filter(p=>p.z>actorZ),projects,hover)
  drawLimbs(ctx,pose,color)
  if (portrait) drawAvatar(ctx,avatar,portrait,gaze)
  else drawEyes(ctx,twoEyes(stage,gaze.look,gaze.head,style.pupilSize,gaze.fixation))
  drawHands(ctx,pose,encounter,w,h,color,work)
  if (work) drawSweat(ctx,pose,-facing,elapsed,reduced)
  drawProjectProps(ctx,propTargets.filter(p=>p.z===undefined || p.z<=actorZ),projects,hover)
  drawProjectFeedback(ctx,propTargets,projects,finger,w,h)
  const age = t-encounter.rippleAt
  if (age>=0 && age<1) glassRipple(ctx,contact.x,contact.y,pose.size*(.07+age*.27),1-age)
  if (settings.open && showPreview && camera.running) drawPreview(faces)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

function drawPreview(faces) {
  const vw = Math.min(160,w*.30), vh = vw*camera.video.videoHeight/camera.video.videoWidth
  if (!Number.isFinite(vh)) return
  ctx.save()
  ctx.translate(w-12,h-vh-15)
  ctx.scale(-1,1)
  ctx.drawImage(camera.video,0,0,vw,vh)
  ctx.strokeStyle='#ffd79f'
  for(const f of faces) ctx.strokeRect((f.x-f.width/2)*vw,(f.y-f.height/2)*vh,f.width*vw,f.height*vh)
  if(camera.palm) {
    ctx.fillStyle='#ffe4a9'
    ctx.beginPath(); ctx.arc((1-camera.palm.x)*vw,camera.palm.y*vh,4,0,Math.PI*2); ctx.fill()
  }
  ctx.restore()
}
