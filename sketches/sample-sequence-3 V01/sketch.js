import { createEngine } from "countdown-engine"

const { renderer, input, run } = createEngine()
const { ctx, canvas } = renderer

let centerX = 0
let centerY = 0
let shapeSize = 0

const totalPoints = 12
let progress = 0
let targetProgress = 0
const easing = 0.08

let isHolding = false
let wasPressed = false

function degreesToRadians(degrees) {
  return degrees * Math.PI / 180
}

function resizeCanvas() {
  centerX = canvas.width / 2
  centerY = canvas.height / 2
  shapeSize = Math.min(canvas.width, canvas.height) / 8
}

function getArcPoint(pointNumber) {
  const radius = shapeSize * 2.3
  const angle = 240 - pointNumber * (120 / (totalPoints - 1))
  const radians = degreesToRadians(angle)
  return {
    x: centerX + radius * 0.75 + radius * Math.cos(radians),
    y: centerY + radius * Math.sin(radians)
  }
}

function getThreePoint(pointNumber) {
  const halfPoints = totalPoints / 2
  let angle
  let bumpCenterY

  if (pointNumber < halfPoints) {
    angle = 200 + pointNumber * 50
    bumpCenterY = centerY - shapeSize
  } else {
    angle = 270 + (pointNumber - halfPoints) * 50
    bumpCenterY = centerY + shapeSize
  }

  const radians = degreesToRadians(angle)
  return {
    x: centerX + shapeSize * Math.cos(radians),
    y: bumpCenterY + shapeSize * Math.sin(radians)
  }
}

function mix(start, end, amount) {
  return start + (end - start) * amount
}

function drawBackground() {
  ctx.fillStyle = "black"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
}

function drawShape() {
  ctx.strokeStyle = "white"
  ctx.lineWidth = shapeSize * 0.4
  ctx.lineCap = "round"
  ctx.lineJoin = "round"

  ctx.beginPath()
  for (let i = 0; i < totalPoints; i++) {
    const arcPoint = getArcPoint(i)
    const threePoint = getThreePoint(i)
    const x = mix(arcPoint.x, threePoint.x, progress)
    const y = mix(arcPoint.y, threePoint.y, progress)

    if (i === 0) {
      ctx.moveTo(x, y)
    } else {
      ctx.lineTo(x, y)
    }
  }
  ctx.stroke()
}

function updateProgress() {
  progress = progress + (targetProgress - progress) * easing
}

function mouseIsOnShape(mouseX, mouseY) {
  const distanceX = mouseX - centerX
  const distanceY = mouseY - centerY
  const distance = Math.sqrt(distanceX * distanceX + distanceY * distanceY)
  return distance < shapeSize * 2.5
}

function handleInput() {
  const isPressed = input.isPressed()

  if (isPressed && !wasPressed) {
    if (mouseIsOnShape(input.getX(), input.getY())) {
      isHolding = true
    }
  }

  if (!isPressed) {
    isHolding = false
  }

  wasPressed = isPressed

  if (isHolding) {
    targetProgress = 1
  } else {
    targetProgress = 0
  }
}

function update(dt) {
  handleInput()
  updateProgress()
  drawBackground()
  drawShape()
}

window.addEventListener("resize", resizeCanvas)

resizeCanvas()
run(update)