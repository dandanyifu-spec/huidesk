// Canvas effects adapted from Desk v1.6, Shared/index.html. The page state remains in app.mjs.
let paintFrame = 0
export function illuminate(canvas, reduced) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}
  const {sin, cos, PI} = Math
  const tau = 2 * PI
  let time = 0
  let previous = 0
  let frame = 0

  // Work in units of the orb's radius, including the glow outside the water.
  ctx.setTransform(165, 0, 0, 165, canvas.width / 2, canvas.height / 2)
  function wash(x, y, rx, ry, angle, colors) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.scale(rx, ry)
    const color = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    for (const [position, tint] of colors) color.addColorStop(position, tint)
    ctx.fillStyle = color
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }

  function surface(t) {
    const outline = new Path2D()
    for (let i = 0; i < 180; i++) {
      const a = tau * i / 180
      const radius = 1 + .048 * sin(3*a - 1.31*t)
        + .035 * cos(2*a + 1.06*t) + .019 * sin(5*a + .85*t)
        + .011 * sin(4*a - 1.92*t)
      outline.lineTo(radius * cos(a), radius * sin(a))
    }
    outline.closePath()
    return outline
  }

  function render(t) {
    ctx.clearRect(-2, -2, 4, 4)
    wash(0, 0, 1.92, 1.92, 0, [
      [0,'#fff'], [.43,'#d6efffaa'], [.55,'#97c9ff59'], [.72,'#86baff1d'], [1,'#659aff00']
    ])
    const shape = surface(t)
    ctx.save()
    ctx.clip(shape)
    ctx.fillStyle = '#effaff'
    ctx.fillRect(-1.2, -1.2, 2.4, 2.4)

    // Two refracted currents pass each other under a milky layer.
    const tide = sin(t*.87)
    const tilt = .52*sin(t*.61)
    wash(.49*cos(t*.72), .31 + .17*tide, 1.5, 1.08, tilt, [
      [0,'#1f70d9'], [.39,'#4ba9ff'], [.7,'#9ee1ff'], [1,'#effaff00']
    ])
    wash(-.64*sin(t*.66), -.38 + .16*cos(t*1.29), 1.32, .73, -.42+tilt, [
      [0,'#ffffff'], [.4,'#fffffffa'], [.77,'#ffffff9c'], [1,'#eaf4ff00']
    ])
    ctx.save()
    ctx.rotate(tilt-.32)
    const crest = .25*cos(t*.83)
    const bend = .67*sin(t*1.12+.7)
    const flow = new Path2D()
    flow.moveTo(-1.6, .2)
    flow.bezierCurveTo(-.82, -1.38+bend, -.19, crest+.91, .53, crest-.26)
    flow.quadraticCurveTo(.8, crest-.68, 1.65, -.27)
    flow.lineTo(1.65, -1.6)
    flow.lineTo(-1.6, -1.6)
    flow.closePath()
    ctx.clip(flow)
    wash(.12*tide, -.27, 1.49, 1.15, 0, [
      [0,'#ffffffed'], [.39,'#fffffff2'], [.74,'#ecfdff91'], [1,'#d2efff00']
    ])
    wash(-.69+.21*tide, -.33, .85, .42, .5, [
      [0,'#62bdffe0'], [.5,'#8dd9ff73'], [1,'#92d7ff00']
    ])
    ctx.restore()

    wash(-.52+.42*tide, .61, 1.23, .62, tilt+.38, [
      [0,'#fff'], [.36,'#e3f9ffef'], [.7,'#a8eeff86'], [1,'#cefaff00']
    ])
    wash(.62*cos(t*.88), .12+.17*tide, 1.06, .37, -.63+tilt, [
      [0,'#fff'], [.37,'#ffffff8a'], [1,'#ffffff00']
    ])
    wash(.23, .93, 1.1, .37, -.14, [
      [0,'#a3a9f6bb'], [.6,'#bed9ff6a'], [1,'#eeeaff00']
    ])
    // Follow the deforming edge with a narrow band of reflected light.
    const rim = ctx.createLinearGradient(-.52, -1, .4, 1)
    rim.addColorStop(0, '#ffffff')
    rim.addColorStop(.31+.09*tide, '#ffffff26')
    rim.addColorStop(.64+.1*tide, '#d3fbffea')
    rim.addColorStop(.92, '#ffffff48')
    rim.addColorStop(1, '#ffffff')
    ctx.strokeStyle = rim
    for (const [width, alpha] of [[.25,.14],[.12,.26],[.055,.42],[.018,.9]]) {
      ctx.lineWidth = width
      ctx.globalAlpha = alpha
      ctx.stroke(shape)
    }
    ctx.restore()
  }

  function tickLight(now) {
    if (previous) time += Math.min(now-previous, 80)/1000
    previous = now
    render(time)
    frame = requestAnimationFrame(tickLight)
  }
  function syncLight() {
    cancelAnimationFrame(frame)
    previous = 0
    if (!reduced.matches && !document.hidden) frame = requestAnimationFrame(tickLight)
  }
  render(time)
  syncLight()
  document.addEventListener('visibilitychange', syncLight)
  reduced.addEventListener('change', syncLight)
  return () => {
    cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange', syncLight)
    reduced.removeEventListener('change', syncLight)

  }
}
export function paintBackground(layer, previous, page, reduced) {
  cancelAnimationFrame(paintFrame)
  const orange = page === 'move'
  if (!orange) {
    layer.width = 1
    layer.height = 1
    return
  }
  const ratio = Math.min(1.5, 1600 / Math.max(innerWidth, innerHeight))
  const w = layer.width = Math.round(innerWidth*ratio)
  const h = layer.height = Math.round(innerHeight*ratio)
  const pen = layer.getContext('2d')
  if (!pen) return
  const color = pen.createLinearGradient(.18*w, 0, .55*w, h)
  color.addColorStop(0, '#ff9922')
  color.addColorStop(.47, '#ff6b00')
  color.addColorStop(1, '#ff4900')

  function fillOrange() {
    pen.globalCompositeOperation = 'source-over'
    pen.fillStyle = color
    pen.fillRect(0, 0, w, h)
  }
  const sweep = !reduced.matches && !document.hidden && previous === 'wake'
  if (!sweep) {
    fillOrange()
    return
  }

  const rows = 4
  const band = h/rows
  const bristles = Array.from({length:rows}, () =>
    Array.from({length:Math.ceil(band*.7)}, () => Math.random()**3))
  const start = performance.now()
  function paint(now) {
    const progress = Math.max(0, (now-start)/760)
    if (progress >= 1) {
      fillOrange()
      return
    }
    // Each pass starts just before the brush above it reaches the edge.
    for (let row=0; row<rows; row++) {
      const fraction = (progress*4.32-row)/1.32
      if (fraction <= 0) break
      const amount = Math.min(1,fraction)
      const right = row%2 === 0
      const tip = (1.38*amount-.19)*w
      const fibers = bristles[row]
      const top = row*band-.46*band
      pen.save()
      pen.globalCompositeOperation = 'source-over'
      // Fill with the same gradient in screen coordinates, even on the return strokes.
      const edge = new Path2D()
      const slope = -.14
      const base = right ? 0 : w
      const offset = slope*h*(base/w-.5)
      edge.moveTo(base, top+offset)
      for (let i=0; i<fibers.length; i++) {
        const v = i/(fibers.length-1)
        const rake = .06*Math.cos(v*5+row) + .018*Math.sin(v*35) + .1*fibers[i]
        const reach = tip+w*rake
        const x = right ? reach : w-reach
        edge.lineTo(x, top+v*1.92*band+slope*h*(x/w-.5))
      }
      edge.lineTo(base, top+1.92*band+offset)
      edge.closePath()
      pen.fillStyle = color
      pen.fill(edge)
      // Sparse trailing hairs leave short streaks below the wet edge.
      pen.strokeStyle = color
      for (let hair=0; hair<15; hair++) {
        const reach = tip - fibers[hair]*.32*w
        if (reach <= 0) continue
        const endX = right ? reach : w-reach
        const y = top + band*(1.9 + hair*.006)
        pen.lineWidth = Math.max(1,band*.022*(1-hair/16))
        pen.beginPath()
        pen.moveTo(base, y+offset)
        pen.lineTo(endX, y+slope*h*(endX/w-.5)-band*.035)
        pen.stroke()
      }
      pen.restore()
    }
    paintFrame = requestAnimationFrame(paint)
  }
  paintFrame = requestAnimationFrame(paint)
}


// Desk v1.6 light field. Keep its phase through setup and focus.
export function startStandbySky(canvas, reduced) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}
  const {sin, cos, PI} = Math
  let width, height, scale, portrait, motes
  let seed = 8724
  function random() {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647
  }

  // A small stationary texture avoids both per-frame pixel reads and shimmering noise.
  const tile = document.createElement('canvas')
  tile.width = tile.height = 180
  const grain = tile.getContext('2d')
  const pixels = grain.createImageData(180, 180)
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i + 3] = random() * 128
    if (random() < .5) pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = 255
  }
  grain.putImageData(pixels, 0, 0)
  canvas.parentNode.style.setProperty('--grain', 'url(' + tile.toDataURL() + ')')

  function brush(rgb, stops, size = 64) {
    const stamp = document.createElement('canvas')
    stamp.width = stamp.height = size
    const pen = stamp.getContext('2d')
    const r = size / 2
    const fill = pen.createRadialGradient(r, r, 0, r, r, r)
    for (const [offset, opacity] of stops) {
      fill.addColorStop(offset, 'rgba(' + rgb + ',' + opacity + ')')
    }
    pen.fillStyle = fill
    pen.fillRect(0, 0, size, size)
    return stamp
  }

  const haze = [[0,1],[.2,.8],[.45,.36],[.75,.065],[1,0]]
  const moon = brush('150,186,244', haze, 256)
  const sun = brush('255,222,177', haze, 256)
  const crisp = [[0,1],[.14,.97],[.28,.38],[.47,.12],[1,0]]
  const soft = [[0,.56],[.35,.63],[.54,.48],[.82,.04],[1,0]]
  const dust = ['255,219,163','205,224,255'].map(tint => [brush(tint, crisp), brush(tint, soft)])

  function shine(brush, x, y, rx, ry, opacity) {
    ctx.globalAlpha = opacity
    ctx.drawImage(brush, x-rx, y-ry, 2*rx, 2*ry)
  }

  function resize() {
    width = canvas.clientWidth
    height = canvas.clientHeight
    if (!width || !height) return
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(2000000 / (width * height)))
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
    ctx.globalCompositeOperation = 'lighter'
    scale = Math.min(1.5, Math.max(.68, Math.min(width, height) / 720))
    portrait = Math.min(1, Math.max(0, 1.5 - width / height))
    seed = 4213
    const count = Math.min(1350, Math.round(180 + width * height / 1150))
    motes = Array.from({length: count}, (_, index) => {
      const depth = random() ** 3
      const blurred = depth > .74
      const warm = random() < .65
      return {
        sprite: dust[warm ? 0 : 1][blurred ? 1 : 0],
        x: random(), y: random(), phase: random() * 2 * PI,
        drift: (2 + 13 * depth) * (random() + .55),
        radius: (1.5 + depth * 5 + (blurred ? 15 * random() ** 3 : 0)) * scale,
        intensity: (blurred ? .07 + .27 * random() : .25 + .73 * random()),
        onWave: index % 3 === 0,
        spread: (random() - random()) * .22
      }
    })
    paint()
  }

  // Each fold is a family of curves with a shared crest and a twisting trailing edge.
  function crest(x, t) {
    const swell = .102 * cos(5.58*x - 2.55 + .6*sin(.36*t))
      + .041 * sin(8.5*x - .43*t - 2.05) + .023 * sin(3*x + t*.58)
      - .19 * (x-.46)**2
    return .737 + portrait * .057 + swell * (1 - .42 * portrait)
  }

  const segments = 80
  const margin = 6
  const ridge = new Float32Array(segments + 1)
  const twist = new Float32Array(segments + 1)
  const curl = new Float32Array(segments + 1)
  function veil(t, near) {
    const phase = near ? t * .36 : -t * .27 + 2
    for (let i = 0; i <= segments; i++) {
      // Extend past both edges so the broad strokes never show their endpoints.
      const x = (i - margin) / (segments - 2 * margin)
      ridge[i] = height * (near ? crest(x,t)
        : .786 + .04*portrait + (1 - .29*portrait)*(.075*cos(6*x + phase) - .06*sin(3.6*x+.4*t)))
      twist[i] = height * (.17 - portrait*.055) * (near
        ? .41 + sin(6.7*x + phase + 1.68)
        : .34 - sin(5.3*x - phase + 2.4))
      curl[i] = height * .063 * sin(8*x - phase + .6)
    }

    const light = ctx.createLinearGradient(0,0,width,0)
    const gleam = .5 + .32 * cos(phase)
    light.addColorStop(0, '#718cc2')
    light.addColorStop(gleam-.17, near ? '#96aacf' : '#887b73')
    light.addColorStop(gleam, near ? '#dedfdc' : '#efd4a8')
    light.addColorStop(gleam+.17, '#8598bc')
    light.addColorStop(1, '#949eb5')
    ctx.strokeStyle = light

    function filament(u, thickness, intensity) {
      ctx.globalAlpha = intensity * (near ? 1 : .48)
      ctx.lineWidth = thickness * scale
      ctx.beginPath()
      for (let i=0; i<=segments; i++) {
        const x = width * (i - margin) / (segments - 2 * margin)
        ctx.lineTo(x, ridge[i] + u*twist[i] + u*u*curl[i])
      }
      ctx.stroke()
    }

    // Broad, diffuse light underneath a small number of sharp silk fibres.
    for (let j=0; j<20; j++) {
      const f = j/20
      filament(f*f, 13+56*f, .017*(1-f) + .005)
    }
    for (let j=0; j<55; j++) {
      const f = j/55
      const u = f*f*(1+.06*sin(j*37+phase))
      filament(u, 1+f*2, (.049+.026*sin(j*8))*(1-f) + .008)
    }
    filament(0, 1.1, .32)
    filament(-.046, .8, .14)
    filament(-.125, .7, .09)
    filament(.47, .65, .16)
  }

  function particles(t) {
    for (const p of motes) {
      const age = t * p.drift
      const x = ((p.x * (width+90) + age) % (width+90)) - 45
      const lift = 11*sin(.42*t + p.phase)
      const y = p.onWave
        ? height * (crest(x/width, t) + p.spread) + lift
        : ((p.y * (height+90) - .42*age) % (height+90) + height+90) % (height+90) - 45 + lift
      const dx = (x/width - .5) * 2.6
      const dy = (y/height - .47) * 3.7
      const focus = Math.min(1, .06 + dx*dx + dy*dy)
      const flicker = .6 + .36 * sin(.73*t + p.phase + age*.025)
      shine(p.sprite, x, y, p.radius, p.radius, p.intensity * flicker * focus)
    }
  }

  let elapsed = 0
  function paint() {
    if (!width || !height) return
    const t = elapsed
    ctx.clearRect(0,0,width,height)
    shine(sun, width*(.22+.1*sin(.18*t)), -.12*height, width*.48, height*.64, .14)
    shine(moon, width*.93, height*(.59+.12*sin(.3*t)), width*.4, height*.52, .1)
    veil(t, false)
    veil(t, true)
    const spark = .5 + .36*cos(.36*t)
    const surface = height*crest(spark,t)
    shine(sun, width*spark, surface, width*.17, height*.095, .21)
    shine(sun, width*spark, surface, 54*scale, 11*scale, .18+.1*sin(t))
    particles(t)
  }

  let request = 0
  let previous = 0
  function animate(now) {
    request = requestAnimationFrame(animate)
    if (now-previous < 1000/30 - 1) return
    if (previous) elapsed += Math.min(100, now-previous)/1000
    previous = now
    paint()
  }
  function syncMotion() {
    cancelAnimationFrame(request)
    previous = 0
    if (!document.hidden && !reduced.matches) request = requestAnimationFrame(animate)
  }
  resize()
  syncMotion()
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  document.addEventListener('visibilitychange', syncMotion)
  reduced.addEventListener('change', syncMotion)
  return () => {
    cancelAnimationFrame(request)
    observer.disconnect()
    document.removeEventListener('visibilitychange', syncMotion)
    reduced.removeEventListener('change', syncMotion)
  }
}
