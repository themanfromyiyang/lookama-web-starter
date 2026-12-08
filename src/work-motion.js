// Hand paths in the prop builder's local coordinates, before rotation and projection.
// The tip stays on the part being serviced even when the viewer moves.
export function workGesture(shape, elapsed) {
  const p = shape.surface
  const phase = elapsed * 4.4
  const a = Math.sin(phase), b = Math.cos(phase)
  let tip, tool
  switch (shape.kind) {
    case 'easel':
      tip = p(.16*a, .62+.095*Math.sin(phase*2), -.066)
      tool = 'brush'
      break
    case 'desk':
      tip = p(-.045+.18*a, .676, -.02+.085*Math.sin(phase*2))
      tool = 'pencil'
      break
    case 'bench':
      tip = p(.032+.012*a, .725+.012*b, -.065)
      tool = 'driver'
      break
    case 'lamp':
      tip = p(.038*a, .76+.20*b, -.043)
      tool = 'cloth'
      break
    case 'scope':
      tip = p(-.21+.024*a, .60+.025*b, .073)
      break
    case 'shelf':
      tip = p(-.17+.08*Math.sin(phase*.5), .51, -.092-.10*(1-b))
      tool = 'book'
      break
    case 'armchair':
      tip = p(.13*a, .354+.08*Math.max(0,b), -.12)
      break
    case 'chair':
      tip = p(.15*a, .433, -.04+.069*b)
      tool = 'cloth'
      break
    default: // Service the clasp on the front of the travel trunk.
      tip = p(.018*a, .32+.041*b, -.24)
      break
  }
  return {tip,tool,beat:b}
}

export function drawWorkTool(ctx, work, grip, size) {
  const {tip,tool} = work
  if (!tool) return
  ctx.save()
  ctx.translate(tip.x,tip.y)
  ctx.rotate(Math.atan2(grip.y-tip.y,grip.x-tip.x))
  const length = Math.hypot(grip.x-tip.x,grip.y-tip.y)
  const unit = size * .014
  if (tool === 'cloth' || tool === 'book') {
    ctx.fillStyle = tool === 'cloth' ? '#98cbb5' : '#8e493c'
    ctx.fillRect(-unit,-unit*2.6,length+unit*2,unit*5.2)
    ctx.fillStyle = tool === 'cloth' ? '#d6ecda' : '#e1c8a3'
    ctx.fillRect(0,-unit*2,length+unit,unit*.65)
  } else {
    ctx.lineCap='round'
    ctx.strokeStyle=tool === 'driver' ? '#bfccc8' : '#d6ac6e'
    ctx.lineWidth=unit*1.2
    ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(length*1.28,0);ctx.stroke()
    ctx.fillStyle=tool === 'brush' ? '#bb7556' : '#504136'
    ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(unit*2.5,-unit);ctx.lineTo(unit*2.5,unit);ctx.fill()
    if (tool === 'driver') {
      ctx.fillStyle='#668f80'
      ctx.fillRect(length*.55,-unit,length*.74,unit*2)
    }
  }
  ctx.restore()
}

export function drawSweat(ctx, pose, side, elapsed, reduced) {
  const {x,y,size} = pose
  ctx.save()
  for (let i=0;i<(reduced ? 1 : 2);i++) {
    const u = reduced ? .4 : (elapsed*.95 + i*.5) % 1
    const r = size * (.015 + .009*u)
    ctx.save()
    ctx.translate(x+side*size*(.30+.07*u),y+size*(-.30+.30*u*u))
    ctx.rotate(-side*.22)
    ctx.globalAlpha = reduced ? .85 : Math.sin(Math.PI*u)
    ctx.fillStyle='#94d9ef';ctx.strokeStyle='#345868';ctx.lineWidth=r*.24
    ctx.beginPath();ctx.moveTo(0,-r*2)
    ctx.bezierCurveTo(r*.32,-r*.7,r*1.6,r*.48,r*.43,r)
    ctx.bezierCurveTo(-r*.73,r*1.48,-r*1.25,r*.30,0,-r*2)
    ctx.fill();ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}
