// Original procedural illustration. Texture is sampled on a sphere so the
// limb foreshortens naturally. It is made once and reused across UI updates.
const tau = 2 * Math.PI
function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
const rng = randomSource(2008)
const field = Float32Array.from({ length: 256 * 256 }, rng)
function noise(x: number, y: number) {
  const u = Math.floor(x), v = Math.floor(y)
  let a = x - u, b = y - v
  a = a * a * (3 - 2 * a)
  b = b * b * (3 - 2 * b)
  const p = u & 255, q = (u + 1) & 255, row = (v & 255) << 8, next = ((v + 1) & 255) << 8
  return (field[row + p]! * (1 - a) + field[row + q]! * a) * (1 - b) + (field[next + p]! * (1 - a) + field[next + q]! * a) * b
}
function fractal(x: number, y: number, octaves: number) {
  let result = 0, amplitude = .53
  for (let n = 0; n < octaves; n++) {
    result += amplitude * noise(x, y)
    const next = 1.65 * x + 1.18 * y + 9.1
    y = -1.18 * x + 1.65 * y + 1.1
    x = next
    amplitude *= .51
  }
  return result
}
const clamp = (n: number) => Math.max(0, Math.min(1, n))
let planet: HTMLCanvasElement | undefined
function makePlanet() {
  const size = 620
  const surface = document.createElement('canvas')
  surface.width = surface.height = size
  const ctx = surface.getContext('2d')!
  const pixels = ctx.createImageData(size, size)
  const salt = randomSource(66891)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + .5) * 2 / size - 1, y = (j + .5) * 2 / size - 1
      const r = x * x + y * y
      if (r >= 1) continue
      const k = (j * size + i) * 4
      const z = Math.sqrt(1 - r)
      const u = Math.atan2(.87 * x + .49 * y, z) * 3.45 + 14
      const v = Math.asin(-.49 * x + .87 * y) * 3.45 + 7
      const warp = fractal(u * 1.6, v * 1.6, 4)
      const land = fractal(u + warp * .98, v + .34 * warp, 8)
      const ridges = Math.pow(Math.abs(fractal(u * 5 + land * 1.5, v * 5 + warp * 2, 6) - .55), .58)
      const coast = clamp((land - .49) * 32)
      const clouds = fractal(2.8 * u + warp * 2.3, 4 * v + .94 * warp, 7)
      const haze = Math.pow(clamp((clouds - .48) * 3), 1.72)
      const sun = clamp(-x * .73 - y * .76 - .26 * z)
      const light = Math.pow(sun, .7)
      const atmospheric = Math.pow(1 - z, 2.8)
      const edge = Math.pow(1 - z, 10)
      const glitter = (salt() - .5) * .16
      const rock = (.19 + (1 - ridges) * .53 + glitter) * coast
      const terrain = (light + .048) * (.105 + rock * .75 + haze * .72 + glitter * .55)
      const scatter = (.115 + sun * .94) * atmospheric
      const glow = (.05 + sun * .95) * edge
      const cities = coast && land < .59 && sun < .12 && noise(u * 23, v * 23) > .64 && salt() > .85 ? salt() ** 2 : 0
      pixels.data[k] = 4 + terrain * 96 + scatter * 76 + glow * 157 + cities * 130
      pixels.data[k + 1] = 12 + terrain * 176 + scatter * 185 + glow * 174 + cities * 186
      pixels.data[k + 2] = 23 + terrain * 212 + scatter * 238 + glow * 195 + cities * 204
      pixels.data[k + 3] = 255 * clamp((1 - r) * size * .36)
    }
  }
  ctx.putImageData(pixels, 0, 0)
  return surface
}

function artwork() {
  const image = document.createElement('canvas')
  image.width = 2000
  image.height = 900
  const c = image.getContext('2d')!
  c.scale(2.5, 2.5)
  c.translate(0, 30)
  const random = randomSource(877)
  function halo(x: number, y: number, r: number, stops: Array<[number, string]>) {
    const fill = c.createRadialGradient(x, y, 0, x, y, r)
    stops.forEach(([offset, color]) => fill.addColorStop(offset, color))
    c.fillStyle = fill
    c.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const cx = 446, cy = 151, r = 121
  halo(cx - 31, cy - 22, 287, [[0, '#087cbf70'], [.45, '#0b729450'], [.75, '#174c7e2c'], [1, '#06193400']])
  for (let i = 0; i < 1280; i++) {
    const x = random() * 800, y = random() * 360 - 30, size = .16 + random() ** 5 * .78
    c.fillStyle = 'rgba(185,228,255,' + (.18 + random() * .68) * clamp(x / 155) + ')'
    c.beginPath(); c.arc(x, y, size, 0, tau); c.fill()
    if (size > .87 && i % 3 === 0) {
      halo(x, y, 7, [[0, '#9edcffa8'], [.23, '#64bcff20'], [1, '#2189cc00']])
    }
  }
  const point = (a: number, b: number, angle: number, t: number) => [
    cx + Math.cos(angle) * Math.cos(t) * a - Math.sin(angle) * Math.sin(t) * b,
    cy + Math.sin(angle) * Math.cos(t) * a + Math.cos(angle) * Math.sin(t) * b,
  ] as const
  function orbit(a: number, b: number, angle: number, from: number, to: number, color: string, width = .75, dash: number[] = []) {
    c.beginPath()
    c.setLineDash(dash)
    c.ellipse(cx, cy, a, b, angle, from, to)
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
    c.setLineDash([])
  }
  function beacon(a: number, b: number, angle: number, t: number, large = false) {
    const [x, y] = point(a, b, angle, t)
    halo(x, y, large ? 24 : 13, [[0, '#f4fdff'], [.12, '#65faffdd'], [.33, '#10d5ff5e'], [1, '#10ceec00']])
    c.strokeStyle = '#60e9ffc4'; c.lineWidth = .8
    c.beginPath(); c.arc(x, y, large ? 8 : 4, 0, tau); c.stroke()
    c.fillStyle = '#e6ffff'
    c.beginPath(); c.arc(x, y, large ? 3.1 : 1.7, 0, tau); c.fill()
  }
  for (const [a, b, angle, color, dashed] of [
    [364, 106, -.24, '#4b8ba45c', false],
    [342, 86, -.24, '#7eecff80', true],
    [294, 67, -.24, '#70e5ff9c', false],
    [236, 102, .34, '#89bed05b', false],
    [211, 149, -.45, '#74c9de60', true],
  ] as const) orbit(a, b, angle, 0, tau, color, .75, dashed ? [2, 5] : [])
  for (let i = 0; i < 124; i++) {
    const t = i * tau / 124
    const [x, y] = point(364, 106, -.24, t)
    const [x2, y2] = point(364 + (i % 8 === 0 ? 8 : 3), 106 + (i % 8 === 0 ? 6 : 2), -.24, t)
    c.strokeStyle = i % 8 === 0 ? '#9bddff93' : '#9bddff47'
    c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke()
  }
  halo(cx - 4, cy - 3, r * 1.48, [[0, '#072b52'], [.63, '#1384aacc'], [.69, '#25ccee53'], [.75, '#0778b21c'], [1, '#0862af00']])
  planet ??= makePlanet()
  c.drawImage(planet, cx - r, cy - r, 2 * r, 2 * r)
  const stroke = c.createLinearGradient(cx - r * .7, cy - r * .7, cx + r * .7, cy + r * .7)
  stroke.addColorStop(0, '#dfffff')
  stroke.addColorStop(.52, '#4dcefc98')
  stroke.addColorStop(.8, '#264a6366')
  stroke.addColorStop(1, '#36587762')
  c.strokeStyle = stroke; c.lineWidth = 1.05
  c.beginPath(); c.arc(cx, cy, r, 0, tau); c.stroke()
  halo(cx - 94, cy - 78, 57, [[0, '#ccffffcc'], [.08, '#75feffd6'], [.34, '#10dcff31'], [1, '#11b6e800']])
  orbit(236, 102, .34, 0, Math.PI, '#88b4c980', .8)
  orbit(342, 86, -.24, 0, Math.PI, '#8ae9ffae', .78, [2, 5])
  orbit(294, 67, -.24, 0, Math.PI, '#39dff927', 4)
  orbit(294, 67, -.24, 0, Math.PI, '#98edffff', 1)
  orbit(364, 106, -.24, 0, Math.PI, '#59a7bf98', .66)
  beacon(294, 67, -.24, 2.4, true)
  beacon(294, 67, -.24, 5.6, true)
  beacon(342, 86, -.24, 3.68)
  beacon(342, 86, -.24, .63)
  beacon(236, 102, .34, 1.65)
  return image
}
let rendered: HTMLCanvasElement | undefined
export function drawOrbit(canvas: HTMLCanvasElement) {
  rendered ??= artwork()
  canvas.width = rendered.width
  canvas.height = rendered.height
  canvas.getContext('2d')!.drawImage(rendered, 0, 0)
}
