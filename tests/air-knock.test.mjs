import assert from 'node:assert/strict'
import test from 'node:test'
import { AirKnock } from '../src/air-knock.js'
import { handGesture, IndexClick } from '../src/contact.js'

// Move a folded or pointing hand along the optical axis of the camera.
function hand(scale, { x = .32, palm = false, point = false } = {}) {
  const landmarks = Array.from({length: 21}, () => ({x, y: .60, z: 0}))
  for (const [i, base] of [5, 9, 13, 17].entries()) {
    const extended = palm || (point && i === 0)
    for (let joint = 0; joint < 4; joint++) {
      const offset = extended ? -.035 * joint : [-.002, -.034, -.026, .02][joint]
      landmarks[base + joint] = {
        x: x + (i - 1.5) * .03 * scale, y: .60 + (-.12 + offset) * scale, z: 0
      }
    }
  }
  return landmarks
}

function sequence(detector, scales, start = 0, options = {}) {
  return scales.flatMap((scale, i) => {
    const marks = hand(scale, options)
    const event = detector.update(marks, handGesture(marks), 1, start + i * .09)
    return event ? [event] : []
  })
}

test('a fist or pointing finger moving forward and back knocks once at the mirrored contact', () => {
  for (const point of [false, true]) {
    const detector = new AirKnock()
    const events = sequence(detector, [1, 1, 1.08, 1.18, 1.22, 1.14, 1.02, 1], 0, {point})
    assert.equal(events.length, 1)
    assert.ok(events[0].x > .65 && events[0].y < .5)
    assert.equal(sequence(detector, [1, 1.09, 1.19, 1.21, 1.12, 1], .8, {point}).length, 1)
  }
})

test('holding a pose, moving laterally, losing tracking, and showing a palm cannot knock', () => {
  const d = new AirKnock()
  assert.deepEqual(sequence(d, [1, 1.02, .99, 1, 1.01, 1]), [])
  assert.deepEqual(sequence(d, [1, 1.15, 1.22, 1.23, 1.15, 1], 1, {palm:true}), [])
  for (const [i, x] of [.2, .25, .3, .35, .4].entries()) {
    const marks = hand(1, {x})
    assert.equal(d.update(marks, handGesture(marks), 1, 2 + i * .09), null)
  }
  assert.deepEqual(sequence(d, [1, 1.13, 1.22], 3), [])
  assert.equal(d.update(null, null, 1, 3.3), null)
  assert.deepEqual(sequence(d, [1.12, 1.02, 1], 3.4), [])
})

test('a sparse camera stream can still catch the recoil after the peak', () => {
  const detector = new AirKnock()
  const frames = [[0,1], [.17,1.04], [.36,1.08], [.54,1.14], [.74,1.22], [.94,1.21], [1.12,1.12]]
  const hits = frames.map(([t,scale]) => {
    const marks = hand(scale)
    return detector.update(marks, handGesture(marks), 1, t)
  })
  assert.deepEqual(hits.slice(0,-1), Array(6).fill(null))
  assert.ok(hits.at(-1))
})

test('index click remembers the aim before curling and never fires on dwell or a lost hand', () => {
  const button = new IndexClick()
  const straight = hand(1, {point:true}), curled = hand(1)
  const sample = (marks, t) => button.update(marks, handGesture(marks), 1, t)
  assert.equal(sample(straight, 0), null)
  assert.equal(sample(straight, .1), null)
  assert.equal(sample(curled, .2), null)
  assert.deepEqual(sample(straight, .3), handGesture(straight).point)
  assert.equal(sample(straight, .4), null)
  assert.equal(sample(curled, .5), null)
  assert.equal(sample(null, .6), null)
  assert.equal(sample(straight, .7), null)
})

test('forward index taps are distinguishable from fist knocks', () => {
  for (const point of [true, false]) {
    const d = new AirKnock()
    const hits = sequence(d,[1,1,1.12,1.20,1.08],0,{point})
    assert.equal(hits.length,1)
    assert.deepEqual(d.indexHit, point ? hits[0] : null)
  }
})
