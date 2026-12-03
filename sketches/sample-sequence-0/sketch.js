import { createEngine } from "countdown-engine"

const { renderer, input, run, finish } = createEngine()
const { ctx, canvas } = renderer

let progress = 0
let targetProgress = 0
let easing = 0.08

let shapeSize = 0

let pressed = false
let started = false


function resizeCanvas() {
  shapeSize = Math.min(canvas.width, canvas.height) / 8
}

function mix(start, end, amount) {
  return start + (end - start) * amount
}

function drawOval(halfWidth, halfHeight, color) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(canvas.width / 2, canvas.height / 2, halfWidth, halfHeight, 0, 0, Math.PI * 2)
  ctx.fill()
}

function getOutsideWidth() {
  let dotWidth = shapeSize * 1.0
  let zeroWidth = shapeSize * 1.3
  return mix(dotWidth, zeroWidth, progress)
}

function getOutsideHeight() {
  let dotHeight = shapeSize * 1.0
  let zeroHeight = shapeSize * 2.0
  return mix(dotHeight, zeroHeight, progress)
}

function getHoleWidth() {
  let thickness = shapeSize * 0.5
  return (getOutsideWidth() - thickness) * progress
}

function getHoleHeight() {
  let thickness = shapeSize * 0.5
  return (getOutsideHeight() - thickness) * progress
}

function drawBackground() {
  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
}

function drawShape() {
  drawOval(getOutsideWidth(), getOutsideHeight(), "black")
  drawOval(getHoleWidth(), getHoleHeight(), "white")
}

canvas.addEventListener("pointerdown", () => {
  pressed = true
  started = true
})

canvas.addEventListener("pointerup", () => {
  pressed = false
})

canvas.addEventListener("pointercancel", () => {
  pressed = false
})

canvas.addEventListener("pointerleave", () => {
  pressed = false
})


function update(dt) {
  targetProgress = pressed ? 1 : 0

  progress += (targetProgress - progress) * easing

  drawBackground()
  drawShape()

  if (started && !pressed && progress <= 0.001) {
    finish()
  }
}

window.addEventListener("resize", resizeCanvas)

resizeCanvas()
run(update)