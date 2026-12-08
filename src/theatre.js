import { clamp, mix, pt } from './math.js'
import { drawWorkTool } from './work-motion.js'

// z=0 是屏幕玻璃，z=1 是后墙。台口固定，深处的物体随观察者位置产生视差。
export function roomProjection(w, h, view) {
  const eye = pt(w * (0.50 + view.x * 0.32), h * (0.46 + view.y * 0.24))
  return (x, y, z) => {
    const k = 1 / (1 + 0.91 * z)
    return pt(mix(eye.x, x * w, k), mix(eye.y, y * h, k))
  }
}

function polygon(ctx, points, fill, stroke) {
  ctx.beginPath()
  points.forEach(({x,y}, i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y))
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke() }
}
function line(ctx, a, b, color, width = 1) {
  ctx.beginPath()
  ctx.moveTo(a.x,a.y)
  ctx.lineTo(b.x,b.y)
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke()
}
function gradient(ctx, a, b, stops) {
  const g = ctx.createLinearGradient(a.x,a.y,b.x,b.y)
  stops.forEach(([at,c]) => g.addColorStop(at,c))
  return g
}
function pool(ctx, x, y, rx, ry, stops) {
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(rx,ry)
  const g = ctx.createRadialGradient(0,0,0,0,0,1)
  stops.forEach(([at,c]) => g.addColorStop(at,c))
  ctx.fillStyle = g
  ctx.fillRect(-1,-1,2,2)
  ctx.restore()
}

function curtain(ctx, w, h, right) {
  ctx.save()
  if (right) { ctx.translate(w,0); ctx.scale(-1,1) }
  // 上缘宽、金绳处收窄，帷幕内侧留出两面侧墙。
  const cw = Math.min(w * 0.23, h * 0.46)
  ctx.scale(cw,h)
  const silk = gradient(ctx, pt(), pt(1,0), [[0,'#220e13'],[.35,'#4f2029'],[.7,'#642a30'],[1,'#33141b']])
  ctx.beginPath()
  ctx.moveTo(0,0); ctx.lineTo(1,0)
  ctx.bezierCurveTo(.94,.18,.52,.46,.20,.59)
  ctx.bezierCurveTo(.21,.70,.30,.85,.34,.974)
  ctx.quadraticCurveTo(.2,.985,0,.956); ctx.closePath()
  ctx.fillStyle=silk; ctx.fill(); ctx.clip()
  for(let i=0;i<12;i++) {
    const a=i/12, b=(i+1)/12
    const fold=gradient(ctx,pt(a,0),pt(b,0),[[0,'#190a1099'],[.45,'#c96b5e3d'],[1,'#18080c99']])
    ctx.beginPath(); ctx.moveTo(a,0); ctx.lineTo(b,0)
    ctx.bezierCurveTo(b*.95,.19,b*.51,.47,b*.20,.59)
    ctx.bezierCurveTo(b*.21,.73,b*.31,.89,b*.35,1)
    ctx.lineTo(a*.35,1)
    ctx.bezierCurveTo(a*.31,.89,a*.21,.73,a*.20,.59)
    ctx.bezierCurveTo(a*.51,.47,a*.95,.19,a,0)
    ctx.fillStyle=fold; ctx.fill()
  }
  ctx.restore()
  ctx.save()
  if(right) { ctx.translate(w,0); ctx.scale(-1,1) }
  ctx.beginPath(); ctx.moveTo(-2,h*.569); ctx.quadraticCurveTo(cw*.08,h*.60,cw*.215,h*.58)
  ctx.strokeStyle='#bd8e53'; ctx.lineWidth=2; ctx.stroke()
  ctx.beginPath(); ctx.moveTo(cw*.177,h*.589); ctx.quadraticCurveTo(cw*.19,h*.64,cw*.125,h*.665)
  ctx.strokeStyle='#a17b48'; ctx.stroke()
  ctx.fillStyle='#b68b50'; ctx.fillRect(cw*.125-1.5,h*.663,3,h*.017)
  ctx.restore()
}

export function paintRoom(ctx,w,h,project) {
  const corners = z => [[0,0],[1,0],[1,1],[0,1]].map(([x,y])=>project(x,y,z))
  const front=corners(0), back=corners(1)
  const [tl,tr,br,bl]=back
  const warmLine='#b296713a'
  polygon(ctx,back,gradient(ctx,tl,br,[[0,'#252425'],[.52,'#48403a'],[1,'#252323']]))
  // 木质护墙板、横梁和地板的边均由同一组空间坐标投影。
  for (const [i,j,shade] of [[0,1,'#292626'],[1,2,'#38302d'],[3,0,'#302c2b'],[2,3,'#534138']]) {
    polygon(ctx,[front[i],front[j],back[j],back[i]],gradient(ctx,front[i],back[i],[[0,'#161518'],[1,shade]]),warmLine)
  }
  for (const side of [0,1]) {
    for(const y of [.08,.76,.94]) line(ctx,project(side,y,0),project(side,y,1),warmLine)
    for(const z of [.18,.43,.7,.97]) {
      line(ctx,project(side,.08,z),project(side,.94,z),'#a18c7133',1.5)
      const points=[[.12,z+.007],[.12,z+.08],[.72,z+.08],[.72,z+.007]].map(([y,d])=>project(side,y,d))
      if(z<.97) polygon(ctx,points,'#1b191b66','#ac92732a')
    }
  }
  for (const z of [.22,.53,.85]) line(ctx,project(0,0,z),project(1,0,z),'#0e0f12',4)
  for(let i=1;i<18;i++) line(ctx,project(i/18,1,0),project(i/18,1,1),'#a18b702d')
  for(const z of [.12,.32,.57,.86]) line(ctx,project(0,1,z),project(1,1,z),'#bd926335')
  // 后墙内嵌双线镜框。
  for(const inset of [.025,.039]) {
    const a=project(inset,inset,1), b=project(1-inset,1-inset,1)
    ctx.strokeStyle=inset<.03?'#c7a4745c':'#b597762d'
    ctx.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y)
  }
  const floor=project(.50,1,.60), lamp=project(.5,0,.48)
  const beamWidth=Math.min(w*.31,h*.66)
  const beam=gradient(ctx,lamp,floor,[[0,'#ffdd9d2b'],[.5,'#efc78813'],[1,'#ffce8c10']])
  polygon(ctx,[pt(lamp.x-6,lamp.y),pt(lamp.x+6,lamp.y),pt(floor.x+beamWidth,floor.y),pt(floor.x-beamWidth,floor.y)],beam)
  pool(ctx,floor.x,floor.y,beamWidth*1.25,h*.09,[[0,'#ffd99480'],[.55,'#d8ad6e3a'],[1,'#d2a66d00']])
  // 格栅中的三个吊灯。
  for(const x of [.23,.50,.77]) {
    const p=project(x,0,.48)
    ctx.fillStyle='#171618'; ctx.fillRect(p.x-7,p.y-6,14,8)
    line(ctx,pt(p.x-5,p.y+2),pt(p.x+5,p.y+2),x===.5?'#ffdf9e':'#9d8767',2)
    if(x===.5) pool(ctx,p.x,p.y+2,29,15,[[0,'#ffd48d66'],[1,'#ffd48d00']])
  }
  curtain(ctx,w,h,false); curtain(ctx,w,h,true)
  const lip=Math.max(5,h*.015)
  ctx.fillStyle='#211c1b'; ctx.fillRect(0,h-lip,w,lip)
  line(ctx,pt(0,h-lip),pt(w,h-lip),'#aa845555')
  for(let i=0;i<11;i++){
    const x=w*(i+.5)/11
    pool(ctx,x,h-lip,12,5,[[0,'#fdda9666'],[1,'#e0aa6700']])
    line(ctx,pt(x-2,h-lip),pt(x+2,h-lip),'#e8bf82',1.5)
  }
}

export function actorPose(w,h,project,encounter,t,reduced,travel) {
  const progress=encounter.progress
  const dest=encounter.point
  const foot=project(travel?.position.x ?? .5,1,mix(travel?.position.z ?? .64,.09,progress))
  const baseSize=Math.min(h*.38,w*.42)
  const size=mix(travel?.jobId != null ? travel.workerSize(w,h) : baseSize,baseSize*1.45,progress)
  const targetX=clamp(dest.x*w+(dest.x>.5?-1:1)*size*.28,size*.46,w-size*.46)
  const x=mix(foot.x,targetX,progress)
  const groundY=foot.y-h*.015
  // 触点较高时踮脚跃起，使手和身体一起抵达玻璃。
  const lift=Math.max(0,groundY-size*.88-dest.y*h)*progress**2
  const floorY=groundY-lift
  const walking=Math.max(4*progress*(1-progress),(travel?.stride ?? 0)*(1-progress))
  const running = travel?.jobId != null && encounter.phase === 'idle'
  const swing = reduced || !running ? 0 : Math.sin(t*20)*walking*size*.15
  const bounce=reduced?0:Math.sin(t*(running ? 20 : 14))*size*(running ? .055 : .025)*walking
  const y=floorY-size*.55-Math.abs(bounce)
  return {x,y,size,floorY,groundY,step:bounce,swing}
}

export function drawLimbs(ctx,pose,color) {
  const {x,y,size:s,floorY,step}=pose
  pool(ctx,x,pose.groundY,s*.44,s*.068,[[0,'#100c0bbb'],[1,'#100c0b00']])
  ctx.lineCap='round'
  for(const side of [-1,1]) {
    const hip=x+side*s*.13, fx=hip+side*pose.swing, fy=floorY-2-Math.max(0,side*step)
    line(ctx,pt(hip,y+s*.18),pt(fx+side*s*.014,fy-s*.035),color,s*.045)
    line(ctx,pt(fx-s*.018,fy-s*.02),pt(fx+side*s*.060,fy-s*.02),color,s*.051)
  }
  ctx.lineCap='butt'
}

export function drawHands(ctx,pose,encounter,w,h,color,work) {
  const {x,y,size:s}=pose
  const reach=encounter.progress**2
  const target=pt(encounter.point.x*w,encounter.point.y*h)
  const activeSide=(work?.tip.x ?? target.x)>x?1:-1
  ctx.lineCap='round'
  for(const side of [-1,1]) {
    const k=side===activeSide?reach:0
    const root=pt(x+side*s*.28,y+s*.11)
    const palm=pt(mix(x+side*(s*.39-pose.swing*.65),target.x,k),mix(y+s*.23,target.y,k))
    const usingTool = work && side === activeSide
    if (usingTool) {
      const handle = work.tool ? s*.085 : 0
      palm.x = work.tip.x - side*handle
      palm.y = work.tip.y - handle*(.85+.17*work.beat)
    } else if (work) {
      palm.x = x + side*s*.31
      palm.y = y + s*(.24+.019*work.beat)
    }
    ctx.strokeStyle=color; ctx.lineWidth=s*.044
    ctx.beginPath(); ctx.moveTo(root.x,root.y)
    ctx.quadraticCurveTo(mix(root.x,palm.x,.42)+side*s*.045, mix(root.y,palm.y,.55)+s*.10,palm.x,palm.y)
    ctx.stroke()
    if (usingTool) drawWorkTool(ctx,work,palm,s)
    ctx.save(); ctx.translate(palm.x,palm.y)
    const r=s*(.035+.029*k)
    ctx.fillStyle=color
    ctx.beginPath(); ctx.ellipse(0,0,r,r*1.1,0,0,2*Math.PI); ctx.fill()
    if(k>.03) {
      ctx.lineWidth=r*.40
      for(let i=-1.5;i<=1.5;i++) {
        line(ctx,pt(i*r*.40,-r*.4),pt(i*r*(.4+.16*k),-r*(.5+k*(1.6-Math.abs(i)*.22))),color,r*.39)
      }
      line(ctx,pt(-side*r*.55,0),pt(-side*r*(.65+.82*k),-r*.52*k),color,r*.45)
    }
    ctx.restore()
  }
  ctx.lineCap='butt'
}

export function glassRipple(ctx,x,y,r,strength) {
  ctx.save()
  ctx.strokeStyle='rgba(255,224,169,'+clamp(strength)*.75+')'
  ctx.lineWidth=1.4
  ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.stroke()
  ctx.restore()
}
