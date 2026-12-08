// 语义分为物件、使用场景和材质。显式物件优先，场景提供联想，标题散列仅决定造型细节。
const themes = [
  ['lamp', /路灯|街灯|灯柱|灯笼|lamp\s*post|street\s*(light|lamp)|lantern|照明|灯具/i, /街区|街景|城市|关卡|城镇|夜游|city|urban|level.design|unreal|\bUE\s*5|\bAGLS/i],
  ['scope', /望远镜|天文镜|telescope/i, /天文|观星|星空|星座|行星|宇宙|astronom|observatory|cosmos|planet|stargaz/i],
  ['armchair', /沙发|扶手椅|躺椅|armchair|sofa/i, /情感|陪伴|疗愈|心理|居家|情绪|companion|emotion|wellbeing|therapy/i],
  ['chair', /椅子?|座椅|chair|seating/i, /剧场|导演|舞台|电影|表演|戏剧|lookama|theat|cinema|film/i],
  ['shelf', /书架|书柜|bookcase|bookshelf/i, /阅读|出版|文献|历史|课程|教材|新中特|图书|library|reading|literat|history/i],
  ['easel', /画架|easel/i, /绘画|画室|美术|插画|配色|画布|studio|paint|illustrat|atelier/i],
  ['bench', /工作台|实验台|workbench/i, /人机|传感|机器人|硬件|电路|电子|robot|sensor|hardware|circuit|hci/i],
  ['desk', /绘图桌|书桌|制图台|drawing.table|desk/i, /毕设|交互|设计|建筑|草图|原型|制图|design|architect|sketch|prototype/i],
  ['trunk', /皮箱|木箱|旅行箱|trunk|chest/i, /旅行|探险|物流|仓储|旅途|travel|storage|voyage/i]
]

function seedOf(text) {
  let value = 2166136261
  for (const ch of text) value = Math.imul(value ^ ch.codePointAt(0), 16777619)
  return value >>> 0
}

export function describeProp(title) {
  const text = title.normalize('NFKC').replace(/[_-]+/g,' ')
  const theme = themes.find(([,noun])=>noun.test(text)) ?? themes.find(([, ,scene])=>scene.test(text))
  const kind = theme?.[0] ?? 'trunk'
  const seed = seedOf(text)
  const woods = [0x9c5d36,0xa17146,0x84563b,0x996342]
  const fabrics = [0x566e59,0xa05744,0x687986,0xc79a60]
  const wood = /白木|白蜡|桦木|birch|ash wood/i.test(text) ? 0xcba77b :
    /胡桃|walnut/i.test(text) ? 0x795035 : woods[seed%woods.length]
  const fabric = /蓝|blue/i.test(text) ? 0x52788e : /红|red/i.test(text) ? 0xab5340 :
    /绿|green/i.test(text) ? 0x607956 : fabrics[(seed>>>4)%fabrics.length]
  const metal = /银|钢|铝|steel|silver/i.test(text) ? 0xa7afb3 : 0xc09654
  return { kind, seed, wood, fabric, metal, slatted: kind==='chair' && /木椅|木工|wood|park|公园/i.test(text) }
}

const add = (a,b) => a.map((v,i)=>v+b[i])
const sub = (a,b) => a.map((v,i)=>v-b[i])
const mul = (a,k) => a.map(v=>v*k)
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit = a => mul(a,1/Math.hypot(...a))

class Model {
  faces=[]
  aim=[0,.5,0]
  face(vertices, color, emissive=false) {
    const normal=unit(cross(sub(vertices[1],vertices[0]),sub(vertices[2],vertices[0])))
    this.faces.push({vertices,color,normal,emissive})
  }
  box(x,y,z,w,h,d,color) {
    const a=x-w/2,b=x+w/2,c=z-d/2,e=z+d/2,t=y+h
    const vertices=[[a,y,c],[b,y,c],[b,t,c],[a,t,c],[a,y,e],[b,y,e],[b,t,e],[a,t,e]]
    for(const face of [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]]){
      this.face(face.map(i=>vertices[i]),color)
    }
  }
  // 两个端面定义圆柱或锥台，适用于灯杆、椅腿和倾斜镜筒。
  tube(a,b,r1,r2,color,sides=10,emissive=false) {
    const axis=unit(sub(b,a))
    const u=unit(cross(axis,Math.abs(axis[1])>.9?[1,0,0]:[0,1,0]))
    const v=cross(axis,u)
    const ring=(center,r)=>Array.from({length:sides},(_,i)=>{
      const t=2*Math.PI*i/sides
      return add(center,add(mul(u,r*Math.cos(t)),mul(v,r*Math.sin(t))))
    })
    const bottom=ring(a,r1), top=ring(b,r2)
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides
      this.face([bottom[i],bottom[j],top[j],top[i]],color,emissive)
    }
    this.face(bottom.reverse(),color,emissive);this.face(top,color,emissive)
  }
}

function chair(m,p) {
  for(const x of [-.21,.21]){
    for(const side of [-1,1]) m.tube([x,.015,side*.19],[x,.46,-side*.16],.021,.022,p.wood,6)
    m.tube([x,.4,.145],[x,.88,.20],.017,.016,p.wood,8)
    m.tube([x,.40,-.14],[x,.57,-.14],.013,.013,p.metal,8)
    m.box(x,.566,0,.047,.027,.38,p.wood)
    m.tube([x-.024,.23,0],[x+.024,.23,0],.027,.027,p.metal,12)
  }
  m.box(0,.405,0,.46,.039,.36,p.slatted?p.wood:p.fabric)
  for(const z of [-.145,.145]) m.box(0,.35,z,.46,.048,.025,p.wood)
  if(p.slatted){
    for(const y of [.65,.72,.79]) m.box(0,y,.18,.45,.043,.026,p.wood)
  } else {
    m.box(0,.655,.175,.45,.155,.025,p.fabric)
    for(const y of [.663,.796]) m.box(0,y,.158,.442,.006,.003,0xd4bd96)
  }
  m.aim=[0,.72,.17]
}

function telescope(m,p){
  const hub=[0,.55,0]
  for(const [x,z] of [[-.26,-.14],[.26,-.14],[.02,.25]]){
    m.tube([x,.018,z],hub,.016,.034,p.wood,8)
    m.tube([x,.009,z],[x*.90,.065,z*.90],.021,.018,0x494341,8)
    m.tube([x*.63,.21,z*.63],[0,.28,0],.009,.009,p.metal,6)
  }
  m.tube([0,.51,0],[0,.63,0],.063,.06,p.metal)
  m.box(0,.62,0,.075,.055,.11,0x55514d)
  const back=[-.23,.59,.11],front=[.28,.83,-.11]
  const along=t=>add(back,mul(sub(front,back),t))
  m.tube(back,front,.058,.079,p.metal,18)
  for(const t of [.06,.47,.94]) m.tube(along(t),along(t+.045),.080,.080,0x59504b,16)
  m.tube(along(1),along(1.08),.089,.091,0xb99359,18)
  m.tube(along(1.081),along(1.09),.076,.076,0x527e88,18)
  m.tube(along(-.21),back,.027,.039,0x4a4645,12)
  m.tube(along(-.25),along(-.20),.040,.040,0x302e30,12)
  m.aim=along(.48)
}

function streetlamp(m,p){
  const iron=0x48514a
  const ring=(y,h,r1,r2,color,n=12,lit=false)=>m.tube([0,y,0],[0,y+h,0],r1,r2,color,n,lit)
  ring(0,.045,.143,.14,iron);ring(.045,.13,.113,.079,iron);ring(.17,.023,.084,.083,p.metal)
  ring(.19,.81,.046,.032,iron);ring(.98,.06,.055,.052,p.metal)
  ring(1.04,.06,.062,.142,iron,6)
  ring(1.1,.225,.105,.14,0xffdc91,6,true)
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3,x=Math.cos(a),z=Math.sin(a)
    m.tube([x*.106,1.1,z*.106],[x*.142,1.325,z*.142],.009,.01,iron,6)
  }
  ring(1.325,.033,.164,.163,iron,6);ring(1.358,.12,.163,.024,iron,6)
  ring(1.478,.04,.025,.006,p.metal,8)
  m.aim=[0,1.21,0]
}

function armchair(m,p){
  for(const x of [-.24,.24])for(const z of [-.17,.17]) m.tube([x,.01,z],[x*.9,.21,z*.9],.021,.035,p.wood,8)
  m.box(0,.16,0,.61,.14,.49,p.wood)
  m.box(0,.285,-.016,.51,.13,.44,p.fabric)
  m.box(0,.32,.19,.59,.39,.11,p.fabric)
  for(const x of [-.28,.28]) {
    m.box(x,.26,0,.10,.21,.49,p.fabric)
    m.tube([x,.47,-.20],[x,.47,.22],.063,.062,p.fabric,12)
  }
  for(const x of [-.16,0,.16])m.tube([x,.54,.129],[x,.54,.14],.012,.012,p.metal,8)
  m.aim=[0,.51,.13]
}

function shelf(m,p){
  for(const x of [-.29,.29])m.box(x,0,0,.035,.92,.245,p.wood)
  m.box(0,.025,.11,.56,.85,.019,0x68503d)
  for(const y of [.045,.33,.60,.91])m.box(0,y,0,.625,.034,.26,p.wood)
  const colors=[p.fabric,0x915c48,0xd2ae7a,0x647774,0x9b8659]
  for(let row=0;row<3;row++){
    let x=-.25
    for(let i=0;i<6;i++){
      const n=(p.seed>>>(i*3+row))&7,w=.033+.005*n,h=.14+.009*n
      const y=[.08,.365,.635][row]
      m.box(x+w/2,y,-.008,w,h,.16,colors[(i+row)%5])
      m.box(x+w/2,y+h*.73,-.09,w*.8,.009,.007,0xd6bb86)
      x+=w+.008
    }
  }
}

function table(m,p,bench){
  for(const x of [-.34,.34])for(const z of [-.19,.19])m.tube([x*1.04,.008,z*1.12],[x,.59,z],.025,.036,p.wood,6)
  m.box(0,.525,0,.72,.08,.37,p.wood);m.box(0,.60,0,.84,.042,.49,p.wood)
  if(bench){
    m.box(-.10,.65,.055,.35,.22,.18,0x77867a)
    m.box(-.13,.694,-.041,.21,.132,.014,0x283130)
    m.box(-.13,.716,-.050,.17,.084,.005,0x8cb5a0)
    for(const x of [.016,.044])m.tube([x,.725,-.039],[x,.725,-.061],.013,.013,p.metal,8)
    m.tube([.24,.645,0],[.24,.68,0],.072,.058,0x514d44)
    m.tube([.24,.675,0],[.20,.895,.02],.012,.012,p.metal)
    m.tube([.20,.895,.02],[.12,.86,-.025],.019,.073,0x627365)
  }else{
    m.box(-.045,.644,-.02,.49,.024,.29,0xe1cba2)
    m.box(-.06,.67,-.075,.41,.011,.019,p.metal)
    m.tube([.265,.644,.085],[.265,.735,.085],.04,.043,p.fabric)
    for(let i=0;i<3;i++)m.tube([.247+i*.015,.71,.085],[.232+i*.028,.827+i*.014,.09],.005,.005,p.wood,5)
  }
  m.aim=[0,.62,0]
}

function easel(m,p){
  for(const x of [-.25,.25])m.tube([x,0,-.12],[x*.16,.98,.08],.019,.021,p.wood,6)
  m.tube([0,.005,.28],[0,.95,.08],.02,.02,p.wood,6)
  m.box(0,.37,-.065,.58,.038,.12,p.wood)
  m.box(0,.408,-.027,.50,.43,.04,0xb69465)
  m.box(0,.425,-.051,.465,.395,.008,0xe6d6b6)
  for(let i=0;i<4;i++)m.box(-.155+i*.10,.49+(i%2)*.055,-.059,.081,.12+i*.024,.005,[p.fabric,0xaa7553,0xcba367,0x83917e][i])
  m.box(0,.84,-.032,.15,.038,.06,p.wood);m.aim=[0,.62,-.045]
}

function trunk(m,p){
  m.box(0,.03,0,.68,.31,.41,p.wood);m.box(0,.35,0,.69,.08,.42,p.wood)
  for(const x of [-.22,.22]){
    m.box(x,.058,-.209,.032,.368,.015,p.metal)
    m.box(x,.426,0,.032,.012,.42,p.metal)
  }
  m.box(0,.284,-.217,.084,.095,.021,0x5b4531)
  m.box(0,.292,-.232,.052,.055,.014,p.metal);m.aim=[0,.27,-.20]
}

export function buildProp(title){
  const spec=describeProp(title), m=new Model()
  const builders={chair,scope:telescope,lamp:streetlamp,armchair,shelf,easel,desk:table,bench:(m,p)=>table(m,p,true),trunk}
  builders[spec.kind](m,spec)
  // 略微转动，让座面和榫架的厚度从正面也可见。
  const angle=((spec.seed%15)-7+17)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
  const rotate=([x,y,z])=>[x*c+z*s,y,-x*s+z*c]
  const vertices=[], indices=new Map()
  const vertexIndex=point=>{
    if(!indices.has(point)){
      indices.set(point,vertices.length)
      vertices.push(rotate(point))
    }
    return indices.get(point)
  }
  const faces=m.faces.map(face=>{
    const n=rotate(face.normal)
    const light=face.emissive?1.08:.68+.49*Math.max(0,-.43*n[0]+.80*n[1]-.42*n[2])
    const rgb=[16,8,0].map(shift=>Math.min(255,Math.round(((face.color>>>shift)&255)*light)))
    return { indices:face.vertices.map(vertexIndex), fill:'rgb('+rgb.join(',')+')' }
  })
  return {kind:spec.kind,vertices,faces,aim:rotate(m.aim),rotate}
}
