
import { createEngine } from "countdown-engine"

const { renderer, input, run } = createEngine()
const { ctx, canvas } = renderer

let centerX = 0
let centerY = 0
let shapeSize = 0

const totalPoints = 12
let progress = 0
let targetProgress = 0
const easing = 0.1

let isDragging = false
let wasPressed = false
let dragStartY = 0

function resizeCanvas() {
	centerX = canvas.width / 2
	centerY = canvas.height / 2
	shapeSize = Math.min(canvas.width, canvas.height) / 8
}

function mix(start, end, amount) {
	return start + (end - start) * amount
}

function getStripPoint(pointNumber) {
	const stripLength = shapeSize * 1.5

	if (pointNumber <= 1) {
		return { x: centerX, y: 0 }
	}

	const stepNumber = pointNumber - 2

	return {
		x: centerX,
		y: stepNumber * (stripLength / 9)
	}
}

function getOnePoint(pointNumber) {
	const oneTop = centerY - shapeSize * 2
	const oneHeight = shapeSize * 4

	if (pointNumber === 0) {
		return {
			x: centerX - shapeSize * 0.8,
			y: oneTop + shapeSize * 0.6
		}
	}

	if (pointNumber === 1) {
		return {
			x: centerX,
			y: oneTop
		}
	}

	const stepNumber = pointNumber - 2

	return {
		x: centerX,
		y: oneTop + stepNumber * (oneHeight / 9)
	}
}

function mouseIsOnStrip(mouseX) {
	const distanceFromCenter = Math.abs(mouseX - centerX)
	return distanceFromCenter < shapeSize * 1.5
}

function updateTarget(mouseY) {
	const dragNeeded = shapeSize * 3
	let dragDistance = mouseY - dragStartY

	if (dragDistance < 0) {
		dragDistance = 0
	}

	targetProgress = dragDistance / dragNeeded

	if (targetProgress > 1) {
		targetProgress = 1
	}
}

function handleInput() {
	const isPressed = input.isPressed()

	if (isPressed && !wasPressed) {
		if (mouseIsOnStrip(input.getX())) {
			isDragging = true
			dragStartY = input.getY()
		}
	}

	if (isPressed && isDragging) {
		updateTarget(input.getY())
	}

	if (!isPressed && wasPressed) {
		isDragging = false
		targetProgress = 0
	}

	wasPressed = isPressed
}

function updateProgress() {
	progress += (targetProgress - progress) * easing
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
		const stripPoint = getStripPoint(i)
		const onePoint = getOnePoint(i)

		const x = mix(stripPoint.x, onePoint.x, progress)
		const y = mix(stripPoint.y, onePoint.y, progress)

		if (i === 0) {
			ctx.moveTo(x, y)
		} else {
			ctx.lineTo(x, y)
		}
	}

	ctx.stroke()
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
