import { drawEyes, eyeRadius, eyeSpacing, twoEyes } from './eyes.js'
import { matrix, pt, transformed } from './math.js'

// 将原稿的形状变到同一个坐标系，保留星环和眼睛原有的倾角。
function readShape(element) {
  const path = new Path2D(element.getAttribute('d') ?? '')
  if (element.localName === 'ellipse') {
    const value = name => element[name].baseVal.value
    path.ellipse(value('cx'), value('cy'), value('rx'), value('ry'), 0, 0, 2 * Math.PI)
  }
  const result = new Path2D()
  result.addPath(path, element.getCTM())
  return result
}

export async function loadAvatar(id) {
  const url = new URL(`../assets/head-candidates/${id}.svg`, import.meta.url)
  const response = await fetch(url)
  if (!response.ok) throw new Error(`无法读取 ${id}`)
  const doc = new DOMParser().parseFromString(await response.text(), 'image/svg+xml')
  const svg = document.importNode(doc.documentElement, true)
  // SVG 需要在文档中才能测量曲线边界；所有测量都只在加载时执行一次。
  svg.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none'
  document.body.append(svg)
  try {
    const whites = svg.querySelector('#eyes')
    const pupils = svg.querySelector('#pupils')
    const sockets = Array.from(whites.children, shape => {
      const box = shape.getBBox()
      const center = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2)
      return { center: center.matrixTransform(shape.getCTM()), path: readShape(shape) }
    })
    const [left, right] = sockets.map(socket => socket.center)
    const scale = (right.x - left.x) / eyeSpacing
    const radius = scale * eyeRadius
    const center = pt((left.x + right.x) / 2, (left.y + right.y) / 2)
    const eyes = sockets.map(socket => ({
      aperture: transformed(socket.path, matrix(-socket.center.x / radius, -socket.center.y / radius, 1 / radius)),
      offsetY: socket.center.y - center.y
    }))
    const pupilSize = pupils.firstElementChild.r.baseVal.value / radius
    const colors = { eye: whites.getAttribute('fill'), pupil: pupils.getAttribute('fill') }
    whites.remove()
    pupils.remove()
    const layers = Array.from(svg.querySelectorAll('path, ellipse'), shape => ({
      path: readShape(shape), fill: shape.getAttribute('fill')
    }))
    return { center, scale, eyes, pupilSize, colors, layers }
  } finally {
    svg.remove()
  }
}

export function avatarLayout(width, height, avatar, pose) {
  const size = pose?.size ?? Math.min(width * 0.85, height * 0.74, 600)
  const scale = size / 256
  const x = (pose?.x ?? width / 2) - size / 2
  const y = (pose?.y ?? height / 2) - size / 2
  const stage = matrix(x + avatar.center.x * scale, y + avatar.center.y * scale, scale * avatar.scale)
  return { x, y, scale, stage }
}

export function drawAvatar(ctx, avatar, layout, gaze) {
  const { stage, scale } = layout
  const eyes = twoEyes(stage, gaze.look, gaze.head, avatar.pupilSize, gaze.fixation)
  const dx = (eyes[0].frame.x + eyes[1].frame.x) / 2 - stage.x
  const dy = (eyes[0].frame.y + eyes[1].frame.y) / 2 - stage.y
  ctx.save()
  ctx.translate(layout.x + dx * 0.65, layout.y + dy * 0.65)
  ctx.scale(scale, scale)
  for (const layer of avatar.layers) {
    ctx.fillStyle = layer.fill
    ctx.fill(layer.path)
  }
  ctx.restore()
  eyes.forEach((eye, i) => {
    eye.aperture = avatar.eyes[i].aperture
    // 鼠标模式下眼眶和瞳孔共享同一个矩阵。
    const offset = avatar.eyes[i].offsetY * scale
    for (const frame of new Set([eye.frame, eye.pupilFrame, eye.glintFrame])) {
      if (frame) frame.y += offset
    }
  })
  drawEyes(ctx, eyes, avatar.colors)
}
