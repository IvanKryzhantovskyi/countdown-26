
import { createEngine } from "countdown-engine"

const { renderer, input, math, run } = createEngine()
const { ctx, canvas } = renderer

const GAP = 50
const SPEED = 0.075
const START_DISTANCE = 450
const FULL_DISTANCE = 80
const RADIUS = 30

let particles = []
let numberPoints = []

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

  const image = tempCtx.getImageData(
    0, 0, width, height
  )

  numberPoints = []

  for (let y = 0; y < height; y += GAP) {
    for (let x = 0; x < width; x += GAP) {
      const index = (y * width + x) * 4

      if (image.data[index + 3] > 128) {
        numberPoints.push({ x, y })
      }
    }
  }
}

function createParticles() {
  particles = []

  const width = canvas.width
  const height = canvas.height

  const count = numberPoints.length

  const rows = Math.max(2, Math.round(
    Math.sqrt(count * height / width)
  ))

  for (let row = 0; row < rows; row++) {

    const start = Math.floor(row * count / rows)
    const end = Math.floor((row + 1) * count / rows)

    const rowCount = end - start

    for (let col = 0; col < rowCount; col++) {

      const i = start + col

      const homeX =
        rowCount > 1
          ? col / (rowCount - 1) * width
          : width / 2

      const homeY =
        row / (rows - 1) * height

      const point = numberPoints[i]

      particles.push({
        x: homeX,
        y: homeY,

        homeX,
        homeY,

        numberX: point.x,
        numberY: point.y
      })
    }
  }
}

function resize() {
  createNumber()
  createParticles()
}

resize()


function update(dt) {
  const width = canvas.width
  const height = canvas.height

  ctx.fillStyle = "black"
  ctx.fillRect(0, 0, width, height)

  const mouseX = input.getX()
  const mouseY = input.getY()

  const centerX = width / 2
  const centerY = height / 2

  const dx = mouseX - centerX
  const dy = mouseY - centerY

  const distance = Math.sqrt(dx * dx + dy * dy)

  let progress = 0

  if (input.hasStarted()) {
    progress = 1 - Math.max(
      0,
      Math.min(
        (distance - FULL_DISTANCE) /
        (START_DISTANCE - FULL_DISTANCE),
        1
      )
    )
  }

  const speed = 1 - Math.pow(1 - SPEED, dt * 60)

  ctx.fillStyle = "white"

  for (const p of particles) {

    const targetX =
      p.homeX +
      (p.numberX - p.homeX) * progress

    const targetY =
      p.homeY +
      (p.numberY - p.homeY) * progress

    p.x += (targetX - p.x) * speed
    p.y += (targetY - p.y) * speed

    ctx.beginPath()
    ctx.arc(p.x, p.y, RADIUS, 0, Math.PI * 2)
    ctx.fill()
  }
}

run(update)