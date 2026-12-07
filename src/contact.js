import { between, clamp, pt } from './math.js'

// 四根手指中至少三根伸直且离开掌根。使用关节夹角，可容忍手掌在画面内旋转。
export function handGesture(points, aspect = 1) {
  if (!points || points.length !== 21) return null
  const xy = i => pt(points[i].x * aspect, points[i].y)
  const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y)
  const wrist=xy(0)
  const fingers=[]
  for (const base of [5,9,13,17]) {
    const knuckle=xy(base), joint=xy(base+1), tip=xy(base+3)
    const a=distance(knuckle,joint), b=distance(joint,tip)
    const straight=((joint.x-knuckle.x)*(tip.x-joint.x)+(joint.y-knuckle.y)*(tip.y-joint.y))/Math.max(1e-8,a*b)
    fingers.push(straight>.75 && distance(tip,wrist)>distance(knuckle,wrist)*1.36)
  }
  if (fingers[0] && !fingers[1] && !fingers[2] && !fingers[3]) {
    return { kind:'point', point:pt(clamp(1-points[8].x),clamp(points[8].y)) }
  }
  if (!fingers.some(Boolean)) {
    return { kind:'fist', point:pt(clamp(1-(points[5].x+points[9].x)/2),clamp((points[5].y+points[9].y)/2)) }
  }
  if (fingers.filter(Boolean).length<3) return null
  const palm=[0,5,9,13,17]
  const mean=axis=>palm.reduce((n,i)=>n+points[i][axis],0)/palm.length
  return { kind:'palm', point:pt(clamp(1-mean('x')),clamp(mean('y'))) }
}

export function openPalm(points, aspect = 1) {
  const hand = handGesture(points, aspect)
  return hand?.kind === 'palm' ? hand.point : null
}

// A click is a point, a brief bend of that index finger, then release.
// Hit-test at the pre-bend fingertip because curling moves the visible cursor.
export class IndexClick {
  aim = null
  bentAt = null
  lastSample = -Infinity

  update(marks, hand, aspect, t) {
    if (!marks || t - this.lastSample > .35 || hand?.kind === 'palm') this.aim = null
    this.lastSample = t
    const span = (a, b) => Math.hypot((a.x-b.x)*aspect, a.y-b.y)
    if (this.aim && (span(marks[0], this.aim.wrist) > this.aim.size * .7 ||
        (this.bentAt !== null && t - this.bentAt > .65))) this.aim = null
    if (!this.aim) this.bentAt = null
    if (hand?.kind === 'point') {
      const clicked = this.bentAt !== null && t - this.bentAt >= .055 ? this.aim.point : null
      this.aim = {point: hand.point, wrist: marks[0], size: span(marks[0], marks[9]), reach: span(marks[0], marks[8])}
      this.bentAt = null
      return clicked
    }
    if (this.aim && hand?.kind === 'fist' && span(marks[0], marks[8]) < this.aim.reach - .22*this.aim.size) {
      this.bentAt ??= t
    } else if (!hand) {
      this.aim = null
    }
    return null
  }
}

export class Encounter {
  point=pt(.5,.5)
  progress=0
  palmSince=null
  lastPalm=-Infinity
  knockUntil=-Infinity
  rippleAt=-Infinity
  phase='idle'

  knock(point,t) {
    this.point=point
    this.knockUntil=t+2.3
    this.rippleAt=t
  }

  update(palm,t,dt) {
    const wasPresent=t-this.lastPalm<.35
    if(palm && t>=this.knockUntil) {
      if(this.palmSince===null) this.palmSince=t
      if(t-this.palmSince>=.18) {
        this.point=wasPresent?between(this.point,palm,1-Math.exp(-dt*15)):palm
        this.lastPalm=t
      }
    } else { this.palmSince=null }
    const active=t-this.lastPalm<.65 || t<this.knockUntil
    const previous=this.progress
    this.progress += (Number(active)-this.progress)*(1-Math.exp(-dt*(active?2.9:2.1)))
    if(active && previous<.91 && this.progress>=.91) this.rippleAt=t
    this.phase=active?(this.progress<.91?'approach':'touch'):(this.progress>.025?'retreat':'idle')
  }
}
