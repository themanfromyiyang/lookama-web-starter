import assert from 'node:assert/strict'
import test from 'node:test'
import { handGesture } from '../src/contact.js'
import { ProjectStage, pointingCursor } from '../src/projects.js'
import { roomProjection } from '../src/theatre.js'
import { describeProp } from '../src/prop-models.js'
import { workGesture } from '../src/work-motion.js'

const items=Array.from({length:8},(_,i)=>({id:String(i+1),name:'项目 '+(i+1)}))
const projection=roomProjection(900,600,{x:0,y:0})
const targets=stage=>stage.targets(projection,900,600)

test('object words take priority over settings, and materials follow the project title',()=>{
  assert.equal(describeProp('夜游街区').kind,'lamp')
  assert.equal(describeProp('剧场里的天文望远镜').kind,'scope')
  assert.equal(describeProp('Astronomical observations').kind,'scope')
  const chair=describeProp('胡桃木公园椅')
  assert.equal(chair.kind,'chair')
  assert.ok(chair.slatted)
  assert.notEqual(chair.wood,describeProp('白蜡木公园椅').wood)
  assert.deepEqual(chair,describeProp('胡桃木公园椅'))
  assert.equal(describeProp('untitled 42').kind,'trunk')
})

test('gesture targets follow the projected object, including a streetlamp high above the floor',()=>{
  const stage=new ProjectStage()
  stage.setProjects([{id:'light',name:'街区照明'}],0)
  for(const view of [{x:0,y:0},{x:-.7,y:.6}]){
    const list=stage.targets(roomProjection(900,600,view),900,600)
    const lamp=list[0]
    assert.equal(stage.hit(list,lamp)?.id,'light')
    assert.ok(lamp.shape.foot.y-lamp.y>100)
    const empty={x:lamp.shape.left-12,y:lamp.y}
    assert.notEqual(stage.hit(list,empty)?.id,'light')
    const center=lamp.shape.faces.find(f=>f.indices.every(i=>lamp.shape.points[i].y>lamp.y+25))
    assert.ok(center)
    const base=center.indices.reduce((p,i)=>({
      x:p.x+lamp.shape.points[i].x/center.indices.length,
      y:p.y+lamp.shape.points[i].y/center.indices.length}),{x:0,y:0})
    assert.equal(stage.hit(list,base)?.id,'light')
  }
})

test('a single extended index finger controls the mirrored stage cursor',()=>{
  const points=Array.from({length:21},()=>({x:.2,y:.78}))
  for(const base of [5,9,13,17]){
    points[base]={x:.2,y:.6}
    points[base+1]={x:.2,y:.50}
    points[base+3]={x:.2,y:base===5?.32:.70}
  }
  const gesture=handGesture(points,4/3)
  assert.equal(gesture.kind,'point')
  const cursor=pointingCursor(gesture.point,800,600)
  assert.ok(Math.abs(cursor.x-700)<1e-6)
  assert.ok(Math.abs(cursor.y-220)<1e-6)
})

test('dwell commits once, walking can be redirected and the actor stays at the chosen prop',()=>{
  const stage=new ProjectStage()
  stage.setProjects(items,0)
  const [first,second]=targets(stage)
  assert.equal(stage.hit(targets(stage),first).id,first.id)
  stage.pointAt(first,0); stage.pointAt(null,.2); stage.pointAt(first,.4)
  stage.pointAt(first,.9); assert.equal(stage.selected,null)
  stage.pointAt(first,1.15); stage.advance(1.55,false)
  assert.equal(stage.selected,items[0].id)
  assert.ok(stage.position.x<.5 && stage.position.x>stage.to.x)
  const midway=stage.position
  stage.choose(second,1.55); stage.advance(1.55,false)
  assert.deepEqual(stage.position,midway)
  stage.advance(5,false)
  assert.deepEqual(stage.position,stage.to)
  assert.equal(stage.current.name,second.item.name)
  stage.setProjects(items.filter(p=>p.id!==second.id),6)
  stage.advance(7,true)
  assert.equal(stage.selected,null)
  assert.deepEqual(stage.position,{x:.5,z:.64})
})

test('holding a page arrow turns one page and exposes all remaining projects',()=>{
  const stage=new ProjectStage()
  stage.setProjects(items,0)
  const nav=targets(stage).find(p=>p.id==='next')
  stage.pointAt(nav,0);stage.pointAt(nav,.74);stage.pointAt(nav,2)
  assert.equal(stage.page,1)
  stage.pointAt(null,2.3);stage.pointAt(nav,2.5);stage.pointAt(nav,3.3)
  assert.equal(stage.page,2)
  assert.deepEqual(targets(stage).filter(p=>p.item).map(p=>p.id),['7','8'])
})

test('custom capacity keeps placed projects reachable after filtering and resizing', () => {
  const stage = new ProjectStage()
  stage.setProjects(items, 0, 5)
  assert.equal(stage.pageCount, 2)
  const props = targets(stage).filter(p => p.item)
  assert.equal(new Set(props.map(p => p.x)).size, 5)
  stage.visit('8', 1)
  assert.equal(stage.page, 1)
  stage.setProjects(items.slice(1), 2, 2)
  assert.equal(stage.page, 3)
  assert.deepEqual(targets(stage).filter(p => p.item).map(p => p.id), ['8'])
  stage.setProjects([], 3, 2)
  assert.deepEqual(targets(stage), [])
  assert.equal(stage.selected, null)
})

test('click opens only the selected project, with a short grace period during fingertip motion', () => {
  const stage = new ProjectStage()
  stage.setProjects(items,0)
  const [a,b] = targets(stage)
  stage.pointAt(a,0)
  assert.equal(stage.clickedProject(a,.1),null)
  stage.pointAt(a,.8)
  assert.equal(stage.clickedProject(a,.9).id,a.id)
  assert.equal(stage.clickedProject(null,1).id,a.id)
  assert.equal(stage.clickedProject(null,2),null)
  stage.pointAt(b,2.1)
  assert.equal(stage.clickedProject(b,2.2),null)
  assert.equal(stage.clickedProject(null,2.2),null)
})

test('worker arrives, stays for a shift and visits every active project across pages', () => {
  const stage = new ProjectStage()
  const list = items.map((p,i) => ({...p, working:[0,1,6].includes(i)}))
  stage.setProjects(list,0,2)
  const visits = []
  let lastArrival = null
  for (let frame=0;frame<600;frame++) {
    const t = frame/20
    if (frame%60===0) stage.setProjects(list,t,2)
    stage.updateWork(t,900,600,false,false)
    stage.advance(t,false)
    if (stage.workSince === null || stage.workSince === lastArrival) continue
    assert.ok(targets(stage).some(p => p.id === stage.jobId))
    assert.deepEqual(stage.position,stage.to)
    if (lastArrival !== null) assert.ok(t-lastArrival >= 4.5)
    lastArrival = stage.workSince
    visits.push(stage.jobId)
  }
  assert.deepEqual(visits.slice(0,4), ['1','2','7','1'])
  assert.equal(stage.selected,null)
})

test('worker drops a cancelled destination in transit and stops when activity becomes unknown', () => {
  const stage = new ProjectStage()
  const [a,b] = items.map(p => ({...p,working:true}))
  stage.setProjects([a,b],0)
  stage.updateWork(0,900,600,false,false)
  stage.advance(.1,false)
  stage.setProjects([b],.1)
  stage.updateWork(.1,900,600,false,false)
  assert.equal(stage.jobId,b.id)
  stage.updateWork(2,900,600,false,false)
  const arrived = stage.workSince
  stage.updateWork(50,900,600,false,false)
  assert.equal(stage.workSince,arrived)
  stage.setProjects([{...b,working:null}],51)
  stage.updateWork(51,900,600,false,false)
  stage.advance(54,false)
  assert.equal(stage.workSince,null)
  assert.equal(stage.jobId,null)
  assert.deepEqual(stage.position,{x:.5,z:.64})
})

test('a manual visit and a glass encounter get priority, then automatic work resumes', () => {
  const stage = new ProjectStage()
  stage.setProjects([{...items[0],working:true},items[1]],0,1)
  stage.updateWork(0,900,600,true,false)
  stage.advance(0,true)
  assert.equal(stage.workSince,0)
  stage.visit('2',1)
  stage.updateWork(2,900,600,true,false)
  assert.equal(stage.page,1)
  assert.equal(stage.clickedProject(targets(stage)[0],2)?.id,'2')
  stage.updateWork(7,900,600,true,true)
  assert.equal(stage.jobId,null)
  stage.updateWork(8,900,600,true,false)
  stage.advance(8,true)
  assert.equal(stage.page,0)
  assert.equal(stage.workSince,8)
  assert.equal(stage.stride,0)
})

test('each prop has a moving contact point on its projected work surface', () => {
  for (const name of ['画架','绘图桌','工作台','灯柱','望远镜','书架','扶手椅','木椅','旅行箱']) {
    const stage = new ProjectStage()
    stage.setProjects([{id:'test',name}],0)
    const {shape} = targets(stage)[0]
    const {tip} = workGesture(shape,0)
    assert.notDeepEqual(tip,workGesture(shape,.26).tip,name)
    assert.ok(tip.x >= shape.left && tip.x <= shape.right,name)
    assert.ok(tip.y >= shape.top && tip.y <= shape.bottom,name)
  }
})
