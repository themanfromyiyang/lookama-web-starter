// 物件的尺寸以舞台为单位。所有顶点与脚下的地板使用同一个透视投影。
export function placeProp(model, slot, project, w, h, count = 3) {
  const size=Math.min(w*.32,w / count,h*.37,320)
  const screen=([x,y,z])=>project(slot.x+x*size/w,1-y*size/h,slot.z+z*size/(h*.84))
  const points=model.vertices.map(screen)
  const floor=model.vertices.map(([x,y,z])=>screen([x+y*.32,0,z+y*.17]))
  const foot=screen([0,0,0]), aim=screen(model.aim)
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y)
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys)
  // 从后至前画各个面。地板上方的视点也参与排序，桌面能遮住下方的横梁。
  const eye=project(0,0,1),k=1/1.91
  const eyeX=(eye.x/(1-k)-slot.x*w)/size
  const eyeY=(h-eye.y/(1-k))/size
  const eyeZ=(-1/.91-slot.z)*h*.84/size
  const distances=model.vertices.map(([x,y,z])=>(x-eyeX)**2+(y-eyeY)**2+(z-eyeZ)**2)
  const faces=model.faces.map(f=>({
    ...f, distance:f.indices.reduce((sum,i)=>sum+distances[i],0)/f.indices.length
  })).sort((a,b)=>b.distance-a.distance)
  return { points,floor,foot,aim,faces,left,right,top,bottom,kind:model.kind,
    surface:(x,y,z)=>screen(model.rotate([x,y,z])) }
}

function polygon(path,points,indices) {
  const first=points[indices[0]]
  path.moveTo(first.x,first.y)
  for(let i=1;i<indices.length;i++){
    const p=points[indices[i]]
    path.lineTo(p.x,p.y)
  }
  path.closePath()
}

function bakeShape(prop) {
  const xs=prop.floor.map(p=>p.x), ys=prop.floor.map(p=>p.y)
  const x=Math.floor(Math.min(prop.left,...xs))-2,y=Math.floor(Math.min(prop.top,...ys))-2
  const width=Math.ceil(Math.max(prop.right,...xs))-x+2,height=Math.ceil(Math.max(prop.bottom,...ys))-y+2
  const canvas=document.createElement('canvas'),ratio=Math.min(window.devicePixelRatio||1,2)
  canvas.width=Math.ceil(width*ratio); canvas.height=Math.ceil(height*ratio)
  const ctx=canvas.getContext('2d')
  ctx.setTransform(ratio,0,0,ratio,-x*ratio,-y*ratio)
  // 所有向光面的地面投影组成一道整体投影，相交处共享阴影浓度。
  const shadow=new Path2D()
  for(const {indices} of prop.faces){
    let area=0
    for(let j=0;j<indices.length;j++){
      const a=prop.floor[indices[j]],b=prop.floor[indices[(j+1)%indices.length]]
      area+=a.x*b.y-b.x*a.y
    }
    if(area>0) polygon(shadow,prop.floor,indices)
  }
  ctx.fillStyle='#180e0c60';ctx.fill(shadow)
  ctx.lineJoin='round';ctx.lineWidth=.4
  for(const {indices,fill} of prop.faces){
    ctx.beginPath();polygon(ctx,prop.points,indices)
    ctx.fillStyle=ctx.strokeStyle=fill
    ctx.fill();ctx.stroke()
  }
  return {canvas,x,y,width,height}
}

export function drawPhysicalProp(ctx,p,highlight) {
  const prop=p.shape
  const working = p.item.working === true
  if(working || highlight || prop.kind==='lamp'){
    const width=Math.max(18,(prop.right-prop.left)*.78)
    ctx.save();ctx.translate(prop.foot.x,prop.foot.y);ctx.scale(width,width*.20)
    const light=ctx.createRadialGradient(0,0,0,0,0,1)
    light.addColorStop(0,working?'#84ffcfcd':highlight?'#ffce7994':'#ffd68770')
    light.addColorStop(1,working?'#59f5be00':'#edc27700')
    ctx.fillStyle=light;ctx.fillRect(-1,-1,2,2);ctx.restore()
    if (working) {
      ctx.save();ctx.strokeStyle='#95edc8';ctx.lineWidth=1.6
      ctx.beginPath();ctx.ellipse(prop.foot.x,prop.foot.y,width*.8,width*.14,0,0,2*Math.PI)
      ctx.stroke();ctx.restore()
    }
  }
  prop.sprite ??= bakeShape(prop)
  const {canvas,x,y,width,height}=prop.sprite
  ctx.drawImage(canvas,x,y,width,height)
}

export function hitsProp(prop,point,pad=6) {
  if(point.x<prop.left-pad || point.x>prop.right+pad || point.y<prop.top-pad || point.y>prop.bottom+pad) return false
  return prop.faces.some(({indices})=>{
    let inside=false
    for(let j=0;j<indices.length;j++){
      const a=prop.points[indices[j]], b=prop.points[indices[(j+1)%indices.length]]
      const dx=b.x-a.x,dy=b.y-a.y
      const t=Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/(dx*dx+dy*dy||1)))
      if(Math.hypot(point.x-a.x-t*dx,point.y-a.y-t*dy)<pad) return true
      if((a.y>point.y)!==(b.y>point.y) && point.x<a.x+(point.y-a.y)*dx/dy) inside=!inside
    }
    return inside
  })
}
