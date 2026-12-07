import { clamp, mix, pt } from './math.js'

import { buildProp } from './prop-models.js'
import { drawPhysicalProp, hitsProp, placeProp } from './stage-props.js'

const home = { x: .5, z: .64 }
const dwellSeconds = .7
const slots = [{ x: .12, z: .39 }, { x: .58, z: .18 }, { x: .88, z: .39 }]

export function pointingCursor(tip,w,h) {
  // 手腕留在取景框里时，指尖也能抵达舞台边缘和地板。
  return pt(clamp((tip.x-.10)/.80)*w,clamp((tip.y-.10)/.60)*h)
}

export class ProjectStage {
  projects = []
  layout = null
  page = 0
  selected = null
  candidate = null
  since = 0
  lastHit = -Infinity
  lastPointed = null
  fired = false
  progress = 0
  position = { ...home }
  from = home
  to = home
  started = 0
  duration = 0
  stride = 0

  setProjects(list, time) {
    if (!Array.isArray(list)) return
    const existing = new Map(this.projects.map(p=>[p.name,p.model]))
    this.projects = list.filter(p => typeof p?.id === 'string' && typeof p.name === 'string' && p.name)
      .map(p=>({...p,model:existing.get(p.name) ?? buildProp(p.name)}))
    this.layout = null
    const index = this.projects.findIndex(p => p.id === this.selected)
    if (this.selected && index < 0) this.goHome(time)
    if (index >= 0) {
      this.page = Math.floor(index / slots.length)
      const stop = this.stopAt(index % slots.length)
      if (stop.x !== this.to.x || stop.z !== this.to.z) this.walk(stop, time)
    }
    this.page = Math.min(this.page, Math.max(0, this.pageCount - 1))
  }

  get pageCount() { return Math.ceil(this.projects.length / slots.length) }
  get current() { return this.projects.find(p => p.id === this.selected) }

  stopAt(slot) {
    const { x, z } = slots[slot]
    return { x: x + (slot===0 ? .19 : -.19), z: z + .09 }
  }

  targets(project, w, h) {
    const view = project(.5,.5,1)
    const key = [w,h,this.page,Math.round(view.x),Math.round(view.y)].join('/')
    if (this.layout?.key===key) return this.layout.targets
    const visible = this.projects.slice(this.page*3,this.page*3+3)
    const targets = visible.map((item,i) => {
      const slot = slots[i]
      const shape=placeProp(item.model,slot,project,w,h)
      return { id:item.id, item, slot:i, z:slot.z, x:shape.aim.x, y:shape.aim.y, shape }
    })
    if (this.pageCount > 1) {
      for (const [id,x] of [['prev',.07],['next',.93]]) {
        targets.push({id,x:x*w,y:.56*h,rx:Math.min(30,w*.065),ry:26})
      }
    }
    this.layout={key,targets}
    return targets
  }

  hit(targets, point) {
    if (!point) return null
    const nav=targets.find(p=>!p.item && Math.abs(point.x-p.x)<=p.rx && Math.abs(point.y-p.y)<=p.ry)
    if(nav) return nav
    let nearest=null
    for(const target of targets){
      if(target.shape && (!nearest || target.z<nearest.z) && hitsProp(target.shape,point)) nearest=target
    }
    return nearest
  }

  pointAt(target, t) {
    const id = target?.id ?? null
    if (!id && t-this.lastHit<.12) return
    if (id) {
      this.lastHit=t
      this.lastPointed=id
    }
    if (id !== this.candidate) {
      this.candidate = id
      this.since = t
      this.fired = false
    }
    this.progress = id ? clamp((t-this.since)/dwellSeconds) : 0
    if (id && !this.fired && this.progress >= 1) {
      this.fired = true
      this.choose(target,t)
    }
  }

  clickedProject(target, t) {
    const id = target?.id ?? (t - this.lastHit < .65 ? this.lastPointed : null)
    return id && id === this.selected ? this.current : null
  }

  choose(target, t) {
    if (target.item) {
      if (this.selected === target.id) return
      this.selected = target.id
      this.walk(this.stopAt(target.slot), t)
    } else if (this.pageCount > 1) {
      this.page = (this.page + (target.id==='prev' ? -1 : 1) + this.pageCount) % this.pageCount
      this.goHome(t)
    }
  }

  goHome(t) {
    this.selected = null
    this.walk(home,t)
  }

  walk(to,t) {
    this.from = this.position
    this.to = to
    this.started = t
    this.duration = Math.min(1.8, 2.6*Math.hypot(to.x-this.from.x,to.z-this.from.z))
  }

  advance(t, reduced) {
    const u = this.duration && !reduced ? clamp((t-this.started)/this.duration) : 1
    const k = u*u*(3-2*u)
    this.position = { x:mix(this.from.x,this.to.x,k), z:mix(this.from.z,this.to.z,k) }
    this.stride = 4*u*(1-u)
  }
}

function fitLabel(ctx, text, width) {
  if (ctx.measureText(text).width<=width) return text
  let cut = text
  while(cut.length && ctx.measureText(cut+'…').width>width) cut=cut.slice(0,-1)
  return cut+'…'
}

export function drawProjectProps(ctx, targets, stage, hover) {
  for (const p of [...targets].sort((a,b)=>(b.z ?? -1)-(a.z ?? -1))) {
    const hot = stage.candidate===p.id || hover?.id===p.id
    ctx.save()
    ctx.lineCap='round'; ctx.lineJoin='round'
    if (!p.item) {
      ctx.translate(p.x,p.y)
      ctx.fillStyle=hot?'#7b6144':'#292422'
      ctx.strokeStyle='#c0a379';ctx.lineWidth=1.3
      ctx.beginPath(); ctx.arc(0,0,16,0,2*Math.PI); ctx.fill(); ctx.stroke()
      const side=p.id==='next'?1:-1
      ctx.lineWidth=1.8
      ctx.beginPath(); ctx.moveTo(-3*side,-5); ctx.lineTo(3*side,0); ctx.lineTo(-3*side,5); ctx.stroke()
    } else {
      const active = p.id===stage.selected
      drawPhysicalProp(ctx,p,hot||active)
      if(hot && !active){
        ctx.font='12px "Segoe UI","Microsoft YaHei",sans-serif'
        const label=fitLabel(ctx,p.item.name,Math.min(230,p.shape.foot.x*1.8))
        const lw=ctx.measureText(label).width+12
        const x=p.shape.foot.x-lw/2,y=p.shape.bottom+3
        ctx.fillStyle='#211b17ed';ctx.fillRect(x,y,lw,18)
        ctx.fillStyle='#ffe5ae';ctx.textAlign='center';ctx.fillText(label,p.shape.foot.x,y+13)
      }
    }
    ctx.restore()
  }
}

export function drawProjectFeedback(ctx, targets, stage, finger, w, h) {
  const selected=targets.find(p=>p.item && p.id===stage.selected)
  if(selected){
    const {item}=selected
    const caption=stage.stride>0 ? '正在前往 · '+item.name :
      item.recent ? item.name+' · 最近聊天：'+item.recent : item.name
    ctx.save();ctx.font='12px "Segoe UI","Microsoft YaHei",sans-serif'
    const label=fitLabel(ctx, caption,Math.min(350,w-40))
    const width=ctx.measureText(label).width+18
    const x=clamp(selected.shape.foot.x-width/2,6,w-width-6)
    const y=Math.min(selected.shape.bottom+3,h-28)
    ctx.fillStyle='#241c18ef';ctx.fillRect(x,y,width,24)
    ctx.fillStyle='#e9cd9f';ctx.textAlign='center';ctx.fillText(label,x+width/2,y+16)
    ctx.restore()
  }
  if(finger){
    ctx.save()
    ctx.fillStyle='#ffeece';ctx.strokeStyle='#ffcf77';ctx.lineWidth=2.5
    ctx.beginPath();ctx.arc(finger.x,finger.y,4,0,Math.PI*2);ctx.fill()
    ctx.beginPath();ctx.arc(finger.x,finger.y,11,-Math.PI/2,-Math.PI/2+Math.PI*2*(stage.candidate?stage.progress:1));ctx.stroke()
    ctx.restore()
  }
}
