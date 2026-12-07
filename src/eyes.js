// 画一对带眼珠的眼睛。几何取自 Lookama 的 engine/two-eyes.ts：
// 两只眼睛贴在一个看不见的球面上，头转动时眼睛随之透视变形，眼珠在眼白里移动。

import { basis, compose, matrix, pt, rad, transformed } from './math.js'

export const style = {
  background: '#0A0A0C',
  eye: '#F2EDFF',
  pupil: '#0A0A0C',
  pupilSize: 0.42 // 眼珠半径，相对眼白半径
}

export const eyeRadius = 48
export const eyeSpacing = 2 * 96 * 0.65

// 舞台布局：眼睛居中，按画布大小缩放。zoom 放大缩小整体。
export function layout(width, height, zoom = 1) {
  const scale = Math.min(width / 460, height / 260) * zoom
  return matrix(width / 2, height / 2, scale)
}

// 从屏幕外的 viewer 向圆盘中心投射一条射线，与屏幕 z=0 相交。
// 在圆心处对透视投影求导，把圆盘的两条切线映射为画布上椭圆的两个轴。
function projectDisc(stage, viewer, center, right, down, radius) {
  const depth = viewer.z - center[2]
  const scale = viewer.z / depth
  const slopeX = (center[0] - viewer.x) / depth
  const slopeY = (center[1] - viewer.y) / depth
  const size = radius * scale
  return compose(stage, matrix(
    center[0] + center[2] * slopeX, center[1] + center[2] * slopeY,
    size * (right[0] + slopeX * right[2]), size * (right[1] + slopeY * right[2]),
    size * (down[0] + slopeX * down[2]), size * (down[1] + slopeY * down[2])
  ))
}

function eyeFacingViewer(stage, viewer, center, turn, right, pupilSize, pupil) {
  const dx = viewer.x - center[0], dy = viewer.y - center[1], dz = viewer.z - center[2]
  const gaze = basis(Math.atan2(dx, dz) / rad, -Math.atan2(dy, Math.hypot(dx, dz)) / rad, 0)
  // 眼眶开口随头部朝向，瞳孔位于球面上并朝向用户，两者有真实的前后间距。
  const rim = center.map((v, i) => v + 0.5 * eyeRadius * turn.f[i])
  const pupilDepth = eyeRadius * Math.sqrt(Math.max(0, 1 - pupilSize ** 2))
  const iris = center.map((v, i) => v + pupilDepth * gaze.f[i])
  // 角膜高光取观察方向与固定左上光源方向的平分线。
  const light = [-0.36, -0.48, 0.8]
  const halfway = gaze.f.map((v, i) => v + light[i])
  const length = Math.hypot(...halfway)
  const glint = center.map((v, i) => v + eyeRadius * halfway[i] / length)
  const pupilFrame = projectDisc(stage, viewer, iris, gaze.r, gaze.d, eyeRadius)
  const glintFrame = projectDisc(stage, viewer, glint, gaze.r, gaze.d, eyeRadius * 0.075)
  // 在透视投影上叠加眼珠扫视，高光与瞳孔一起移动。
  glintFrame.x += pupilFrame.a * pupil.x + pupilFrame.c * pupil.y
  glintFrame.y += pupilFrame.b * pupil.x + pupilFrame.d * pupil.y
  return {
    frame: projectDisc(stage, viewer, rim, right, turn.d, eyeRadius),
    pupilFrame, glintFrame, pupil, pupilSize
  }
}

// look：眼珠方向，长度不超过 1。head：头部朝向，x、y 各在 -1 到 1 之间。
// frame 定位眼白，pupilFrame 定位瞳孔；pupil 的坐标相对于 pupilFrame。
export function twoEyes(stage, look, head, pupilSize = style.pupilSize, fixation = null) {
  const headShare = 0.70
  const yaw = fixation ? Math.atan(head.x) / rad * headShare : head.x * 6.4
  const pitch = fixation ? Math.atan2(head.y, Math.hypot(1, head.x)) / rad * headShare : head.y * 5.2
  const turn = basis(yaw, -pitch, yaw * 0.28)
  const split = 16 * rad // 两只眼睛在球面上相隔的角度的一半
  const radius = 0.65 / Math.sin(split)
  // 检测结果以用户瞳距为单位，这里按 63 mm 估算，换到角色的舞台坐标。
  const unit = 63 * (96 / 25.4) / stage.a
  const viewer = fixation && { x: fixation.x * unit, y: fixation.y * unit, z: fixation.z * unit }
  const pupil = pt(0.48 * look.x, 0.4 * look.y)
  return [-1, 1].map((side) => {
    const c = Math.cos(split),
      s = Math.sin(split) * side
    const at = turn.turn(s, 0, c),
      right = turn.turn(c, 0, -s)
    if (viewer) {
      // 转头枢轴位于眼球后方；双眼间距取原造型的正面间距。
      const pivotDepth = 56
      const center = turn.turn(side * eyeSpacing / 2, 0, pivotDepth)
      center[2] -= pivotDepth + 64
      return eyeFacingViewer(stage, viewer, center, turn, right.map(v => v / c), pupilSize, pupil)
    }
    const frame = compose(
      stage,
      matrix(
        96 * at[0] * radius,
        96 * at[1] * radius,
        (48 * right[0]) / c,
        (48 * right[1]) / c,
        48 * turn.d[0],
        48 * turn.d[1]
      )
    )
    return { frame, pupilFrame: frame, pupil, pupilSize }
  })
}

export function drawEyes(ctx, eyes, colors = style) {
  for (const e of eyes) {
    const white = new Path2D()
    white.arc(0, 0, 1, 0, 2 * Math.PI)
    const pupil = new Path2D()
    pupil.ellipse(e.pupil.x, e.pupil.y, e.pupilSize * (e.pupilAspect ?? 1), e.pupilSize,
      Math.atan2(e.pupil.y, e.pupil.x), 0, 2 * Math.PI)
    const whitePath = transformed(e.aperture ?? white, e.frame)
    ctx.save()
    ctx.clip(whitePath)
    ctx.fillStyle = colors.eye
    ctx.fill(whitePath)
    ctx.fillStyle = colors.pupil
    ctx.fill(transformed(pupil, e.pupilFrame ?? e.frame))
    if (e.glintFrame) {
      ctx.fillStyle = colors.eye
      ctx.fill(transformed(white, e.glintFrame))
    }
    ctx.restore()
  }
}
