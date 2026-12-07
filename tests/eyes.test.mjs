import assert from 'node:assert/strict'
import test from 'node:test'
import { layout, twoEyes } from '../src/eyes.js'
import { apply, pt } from '../src/math.js'
import { Look } from '../src/look.js'
import { faceGaze } from '../src/camera.js'

test('a settled face target moves both pupils visibly inside the avatar sockets', () => {
  const stage = layout(190, 110)
  for (const [x, y] of [[-.32, 0], [.32, 0], [0, -.22], [0, .22]]) {
    const look = new Look()
    const target = faceGaze({ x: x * 8, y: y * 8, z: 8 }, 4 / 3)
    look.update(target, 0)
    const gaze = look.update(target, 1)
    for (const eye of twoEyes(stage, gaze.look, gaze.head, .43, gaze.fixation)) {
      const pupil = apply(eye.pupilFrame, eye.pupil.x, eye.pupil.y)
      const displacement = x ? (pupil.x - eye.frame.x) * Math.sign(x)
                             : (pupil.y - eye.frame.y) * Math.sign(y)
      assert.ok(displacement > .25 * Math.hypot(eye.frame.a, eye.frame.b))
    }
  }
})

test('both pupil centres lie on the sightlines from the observer through the screen', () => {
  for (const stage of [layout(460, 260), layout(1440, 900)]) {
    for (const distance of [4, 12]) {
      for (const sign of [-1, 1]) {
        const viewer = { x: sign * 0.375 * distance, y: sign * 0.28 * distance, z: distance }
        const eyes = twoEyes(stage, pt(), pt(), 0.42, viewer)
        const mmToCss = 96 / 25.4
        const unit = 63 * mmToCss
        for (const [i, eye] of eyes.entries()) {
          // Hold the head stationary to isolate the change in viewpoint.
          const eyeX = (i === 0 ? -62.4 : 62.4) * stage.a
          const eyeZ = -64 * stage.a
          const t = -eyeZ / (viewer.z * unit - eyeZ)
          const pupil = apply(eye.pupilFrame, eye.pupil.x, eye.pupil.y)
          assert.ok(Math.abs(pupil.x - (stage.x + eyeX + t * (viewer.x * unit - eyeX))) < 1e-6)
          assert.ok(Math.abs(pupil.y - (stage.y + t * viewer.y * unit)) < 1e-6)
        }
      }
    }
  }
})

test('after the head turns, the gaze stays forward within the moving eye sockets', () => {
  const stage = layout(460, 260)
  for (const sign of [-1, 1]) {
    const head = pt(sign * 0.375, sign * 0.28)
    const eyes = twoEyes(stage, pt(), head, 0.42, { x: head.x * 8, y: head.y * 8, z: 8 })
    for (const eye of eyes) {
      const pupil = apply(eye.pupilFrame, eye.pupil.x, eye.pupil.y)
      const offset = Math.hypot(pupil.x - eye.frame.x, pupil.y - eye.frame.y)
      assert.ok(offset < 0.2 * Math.hypot(eye.frame.a, eye.frame.b))
    }
    assert.ok(sign * ((eyes[0].frame.x + eyes[1].frame.x) / 2 - stage.x) > 8)
  }
})
