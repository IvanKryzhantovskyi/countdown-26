import { createEngine } from "countdown-engine"

const { renderer, input, run } = createEngine()
const { ctx, canvas } = renderer

const SPEED = 0.075
const START_DISTANCE = 450
const FULL_DISTANCE = 80

const TARGET_COUNT = 420
const MIN_RADIUS = 10
const MAX_RADIUS = 27
const CELL_SIZE = 36

// Внешний вид
const BUBBLE_COLOR = "rgba(220, 225, 235, 0.85)"
const LINE_WIDTH = 1.5

// Лёгкое движение в покое
const DRIFT_MIN = 8 // амплитуда, px
const DRIFT_MAX = 26
const DRIFT_SPEED_MIN = 0.35 // рад/с — чем меньше, тем медленнее
const DRIFT_SPEED_MAX = 0.5
const DRIFT_IN_NUMBER = 0.3 // доля движения, которая остаётся, когда цифра собрана

let particles = []
let numberPoints = []
let time = 0

function random(min, max) {
  return min + Math.random() * (max - min)
}

function createNumber() {
  const tempCanvas = document.createElement("canvas")
  const tempCtx = tempCanvas.getContext("2d")

  tempCanvas.width = canvas.width
  tempCanvas.height = canvas.height

  const width = canvas.width
  const height = canvas.height

  const fontSize = Math.min(width * 0.65, height * 0.8)

  tempCtx.fillStyle = "white"
  tempCtx.font = `900 ${fontSize}px Helvetica`
  tempCtx.textAlign = "center"
  tempCtx.textBaseline = "middle"

  tempCtx.fillText("2", width / 2, height / 2)

  const data = tempCtx.getImageData(0, 0, width, height).data

  numberPoints = []

  // Пространственная сетка, чтобы быстро проверять перекрытия
  const grid = new Map()

  function canPlace(x, y, radius) {
    const gx = Math.floor(x / CELL_SIZE)
    const gy = Math.floor(y / CELL_SIZE)

    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const neighbors = grid.get(`${gx + ox}:${gy + oy}`) || []

        for (const p of neighbors) {
          const distance = Math.hypot(x - p.x, y - p.y)

          // 0.65 — пузырьки могут заметно наезжать друг на друга.
          // Меньше = плотнее и больше наездов, больше = реже.
          if (distance < (radius + p.r) * 0.65) return false
        }
      }
    }

    return true
  }

  let attempts = 0

  while (numberPoints.length < TARGET_COUNT && attempts < 50000) {
    attempts++

    const x = random(0, width)
    const y = random(0, height)

    if (data[(Math.floor(y) * width + Math.floor(x)) * 4 + 3] < 128) continue

    const r = random(MIN_RADIUS, MAX_RADIUS)

    if (!canPlace(x, y, r)) continue

    const point = { x, y, r }
    numberPoints.push(point)

    const key = `${Math.floor(x / CELL_SIZE)}:${Math.floor(y / CELL_SIZE)}`

    if (!grid.has(key)) grid.set(key, [])
    grid.get(key).push(point)
  }
}

function createParticles() {
  const width = canvas.width
  const height = canvas.height

  particles = numberPoints.map(point => {
    const homeX = random(0, width)
    const homeY = random(0, height)

    return {
      x: homeX,
      y: homeY,

      homeX,
      homeY,

      numberX: point.x,
      numberY: point.y,

      r: point.r,

      // Индивидуальный дрейф: свои амплитуда, скорость и фаза по осям
      amp: random(DRIFT_MIN, DRIFT_MAX),
      speedX: random(DRIFT_SPEED_MIN, DRIFT_SPEED_MAX),
      speedY: random(DRIFT_SPEED_MIN, DRIFT_SPEED_MAX),
      phaseX: random(0, Math.PI * 2),
      phaseY: random(0, Math.PI * 2)
    }
  })
}

function resize() {
  createNumber()
  createParticles()
}

resize()

// Все круги — один путь и один stroke(): быстро и просто
function drawBubbles() {
  ctx.beginPath()

  for (const p of particles) {
    ctx.moveTo(p.x + p.r, p.y)
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
  }

  ctx.strokeStyle = BUBBLE_COLOR
  ctx.lineWidth = LINE_WIDTH
  ctx.stroke()
}

function update(dt) {
  const width = canvas.width
  const height = canvas.height

  time += dt

  ctx.fillStyle = "black"
  ctx.fillRect(0, 0, width, height)

  const distance = Math.hypot(
    input.getX() - width / 2,
    input.getY() - height / 2
  )

  let progress = 0

  if (input.hasStarted()) {
    progress =
      1 -
      Math.max(
        0,
        Math.min(
          (distance - FULL_DISTANCE) / (START_DISTANCE - FULL_DISTANCE),
          1
        )
      )
  }

  const speed = 1 - Math.pow(1 - SPEED, dt * 60)

  // Чем больше собрана цифра, тем меньше дрейф (но не до нуля — она «живая»)
  const driftScale = 1 - progress * (1 - DRIFT_IN_NUMBER)

  for (const p of particles) {
    const driftX = Math.sin(time * p.speedX + p.phaseX) * p.amp * driftScale
    const driftY = Math.cos(time * p.speedY + p.phaseY) * p.amp * driftScale

    const targetX = p.homeX + (p.numberX - p.homeX) * progress + driftX
    const targetY = p.homeY + (p.numberY - p.homeY) * progress + driftY

    p.x += (targetX - p.x) * speed
    p.y += (targetY - p.y) * speed
  }

  drawBubbles()
}

run(update)