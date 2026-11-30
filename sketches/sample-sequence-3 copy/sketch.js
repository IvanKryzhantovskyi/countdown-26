
import { createEngine } from "countdown-engine"

const { renderer, run } = createEngine()
const { ctx, canvas } = renderer

const WIDTH = 120
const SPEED = 600
const BACK = 900
const SCALE = 2
const BEND = 0.35
const STEP = 3

let points = [], progress = 0
let drawing = false, cursor = null
let last = performance.now()

const curves = [
  [[-90, -130], [10, -210], [145, -170], [110, -75]],
  [[110, -75], [85, -25], [25, -15], [-15, 0]],
  [[-15, 0], [85, -25], [155, 65], [100, 140]],
  [[100, 140], [40, 215], [-65, 175], [-105, 125]]
]

const bezier = ([a, b, c, d], t) => {
  const u = 1 - t, A = u ** 3, B = 3 * u * u * t, C = 3 * u * t * t, D = t ** 3

  return {
    x: A * a[0] + B * b[0] + C * c[0] + D * d[0],
    y: A * a[1] + B * b[1] + C * c[1] + D * d[1]
  }
}

const sample = (c, n) =>
  Array.from({ length: n }, (_, i) => bezier(c, (i + 1) / n))

const three = curves.flatMap(c => sample(c, 300))

// Лента
function ribbon(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y
  const len = Math.hypot(dx, dy)
  const bend = BEND * (Math.random() < 0.5 ? -1 : 1)

  return sample([
    [from.x, from.y],
    [from.x + dx * 0.3 - dy * bend, from.y + dy * 0.3 + dx * bend],
    [to.x - dx * 0.3, to.y - dy * 0.3],
    [to.x, to.y]
  ], Math.ceil(len * 2))
}

// Равномерное распределение точек
function resample(pts) {
  return pts.reduce((out, p) => {
    const q = out[out.length - 1]
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) >= STEP) out.push(p)
    return out
  }, [])
}

// Координаты курсора
const pos = e => {
  const r = canvas.getBoundingClientRect()
  return {
    x: (e.clientX - r.left) * canvas.width / r.width,
    y: (e.clientY - r.top) * canvas.height / r.height
  }
}

window.addEventListener("pointermove", e => cursor = pos(e))

canvas.addEventListener("pointerdown", e => {
  cursor = pos(e)

  const digit = three.map(p => ({
    x: canvas.width / 2 + p.x * SCALE,
    y: canvas.height / 2 + p.y * SCALE
  }))

  points = resample([...ribbon(cursor, digit[0]), ...digit])
  progress = 0
  drawing = true
})

const stop = () => drawing = false
canvas.addEventListener("pointerup", stop)
canvas.addEventListener("pointercancel", stop)

// Отрисовка
function dot(p) {
  ctx.beginPath()
  ctx.arc(p.x, p.y, WIDTH / 2, 0, Math.PI * 2)
  ctx.fill()
}

function stroke(pts) {
  if (!pts.length) return

  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  pts.forEach(p => ctx.lineTo(p.x, p.y))
  ctx.stroke()
}

run(() => {
  const now = performance.now()
  const dt = Math.min((now - last) / 1000, 0.05)
  last = now

  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = ctx.strokeStyle = "black"
  ctx.lineWidth = WIDTH
  ctx.lineCap = ctx.lineJoin = "round"

  if (points.length) {
    progress = Math.max(0, Math.min(
      progress + (drawing ? SPEED : -BACK) * dt / STEP,
      points.length
    ))

    if (!progress && !drawing) points = []
  }

  if (points.length) {
    const visible = points.slice(0, Math.max(1, Math.floor(progress)))
    dot(visible[0])
    stroke(visible)
  }

  if (cursor && !drawing && !points.length) dot(cursor)
})
