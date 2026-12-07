import assert from 'node:assert/strict'
import test from 'node:test'
import { Encounter, openPalm } from '../src/contact.js'
import { pt } from '../src/math.js'
import { roomProjection } from '../src/theatre.js'

test('an extended palm is mirrored to the glass, while curled fingers are ignored', () => {
  const landmarks=Array.from({length:21},()=>pt(.3,.8))
  for(const base of [5,9,13,17]) {
    for(let j=0;j<4;j++) landmarks[base+j]=pt(.2+base*.006,.64-j*.055)
  }
  const palm=openPalm(landmarks,4/3)
  assert.ok(palm.x>.7 && palm.y>.6)
  for(const base of [5,9,13,17]) landmarks[base+3].y=.71
  assert.equal(openPalm(landmarks),null)
})

test('short detections are ignored and a held palm leads to contact, a pause, and retreat', () => {
  const encounter=new Encounter(), palm=pt(.7,.3)
  const tick=(first,last,hand)=>{
    for(let i=first;i<=last;i++) encounter.update(hand,i/60,1/60)
  }
  tick(0,5,palm)
  tick(6,18,null)
  assert.equal(encounter.phase,'idle')
  tick(19,120,palm)
  assert.equal(encounter.phase,'touch')
  tick(121,130,null)
  assert.equal(encounter.phase,'touch')
  tick(131,169,null)
  assert.equal(encounter.phase,'retreat')
  tick(170,290,null)
  assert.equal(encounter.phase,'idle')
})

test('a knock can lead to contact without camera frames', () => {
  const encounter=new Encounter()
  encounter.knock(pt(.72,.24),0)
  for(let i=0;i<100;i++) encounter.update(null,i/60,1/60)
  assert.equal(encounter.phase,'touch')
  assert.deepEqual(encounter.point,pt(.72,.24))
})

test('a visible palm cannot pull the actor away from a fresh knock', () => {
  const encounter = new Encounter()
  const palm = pt(.2, .7)
  for (let i = 0; i < 60; i++) encounter.update(palm, i / 60, 1 / 60)
  const tapped = pt(.82, .36)
  encounter.knock(tapped, 1)
  for (let i = 60; i < 150; i++) encounter.update(palm, i / 60, 1 / 60)
  assert.deepEqual(encounter.point, tapped)
  for (let i = 150; i < 280; i++) encounter.update(palm, i / 60, 1 / 60)
  assert.ok(Math.abs(encounter.point.x - palm.x) < .01)
})

test('moving left leaves the glass fixed and exposes more of the right wall', () => {
  const centered=roomProjection(900,600,pt())
  const left=roomProjection(900,600,pt(-.5,0))
  assert.deepEqual(left(1,1,0),centered(1,1,0))
  assert.ok(left(1,1,1).x<centered(1,1,1).x)
})
