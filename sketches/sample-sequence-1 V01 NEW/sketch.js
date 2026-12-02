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

// how much of the strip has been pulled into view (0 = hidden above screen, 1 = fully out)
let reveal = 0
let targetReveal = 0

let isDragging = false
let wasPressed = false
let dragStartY = 0

let isLeaving = false
let exitOffset = 0
let exitSpeed = 0
const exitAcceleration = 0.06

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

	// the strip starts fully hidden above the screen (including its round cap)
	// and slides down as it is revealed; squared so the start feels slow and subtle
	const hiddenDistance = stripLength + shapeSize * 0.2
	const shown = reveal * reveal
	const offsetY = -hiddenDistance * (1 - shown)

	if (pointNumber <= 1) {
		return { x: centerX, y: offsetY }
	}

	const stepNumber = pointNumber - 2

	return {
		x: centerX,
		y: stepNumber * (stripLength / 9) + offsetY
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
	const revealNeeded = shapeSize * 2
	let dragDistance = mouseY - dragStartY

	if (dragDistance < 0) {
		dragDistance = 0
	}

	targetProgress = dragDistance / dragNeeded
	targetReveal = dragDistance / revealNeeded

	if (targetProgress > 1) {
		targetProgress = 1
	}

	if (targetReveal > 1) {
		targetReveal = 1
	}
}

function handleInput() {
	const isPressed = input.isPressed()

	if (isPressed && !wasPressed && !isLeaving) {
		if (mouseIsOnStrip(input.getX()) && input.getY() < shapeSize * 3) {
			isDragging = true
			dragStartY = input.getY()
		}
	}

	if (isPressed && isDragging) {
		updateTarget(input.getY())
	}

	if (!isPressed && wasPressed && isDragging) {
		isDragging = false
		isLeaving = true
		exitOffset = 0
		exitSpeed = 0
		targetProgress = progress // freeze the morph where it is
		targetReveal = reveal // freeze the reveal where it is
	}

	wasPressed = isPressed
}

function updateProgress() {
	progress += (targetProgress - progress) * easing
	reveal += (targetReveal - reveal) * easing
}

function updateExit() {
	if (!isLeaving) {
		return
	}

	exitSpeed += shapeSize * exitAcceleration
	exitOffset += exitSpeed

	// fully above the screen: reset to the blank initial state
	if (exitOffset > centerY + shapeSize * 3) {
		isLeaving = false
		exitOffset = 0
		exitSpeed = 0
		progress = 0
		targetProgress = 0
		reveal = 0
		targetReveal = 0
	}
}

function drawBackground() {
	ctx.fillStyle = "white"
	ctx.fillRect(0, 0, canvas.width, canvas.height)
}

function drawShape() {
	ctx.strokeStyle = "black"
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
	updateExit()
	drawBackground()

	if (isDragging || isLeaving) {
		ctx.save()
		ctx.translate(0, -exitOffset)
		drawShape()
		ctx.restore()
	}
}

window.addEventListener("resize", resizeCanvas)

resizeCanvas()
run(update)