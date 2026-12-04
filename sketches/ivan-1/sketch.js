import { createEngine } from "countdown-engine"

const { renderer, input, run, finish, audio } = createEngine()
const { ctx, canvas } = renderer

const birthSound = await audio.load("birth.mp3")
const connectionSound = await audio.load("connection.mp3")
const whooshSound = await audio.load("whoosh.mp3")

const finishDelay = 0.4 // пауза в секундах после ухода за экран
let finishWait = 0

let centerX = 0
let centerY = 0
let shapeSize = 0

const totalPoints = 12
let progress = 0
let targetProgress = 0
const easing = 0.1

let reveal = 0
let targetReveal = 0

let isDragging = false
let wasPressed = false
let dragStartY = 0

let isLeaving = false
let exitOffset = 0
let exitSpeed = 0
const exitAcceleration = 0.03 // acceleration
let hasFinished = false

// appearance
const introDelay = 0.3
const introDuration = 0.8 // lowers and springs
const introOvershoot = 1.8 // overshoots and returns
const restReveal = 0.64 // protrudes from the top
let introTime = 0
let introDone = false
let birthPlayed = false
const birthSoundReveal = 0.2 // порог появления палочки, подберите на слух

// fell into place
const placedStiffness = 0.05 // resilience of the fit into place
const placedDamping = 0.78 // spring (less = faster)
let isPlaced = false
let placedVelocity = 0

function resizeCanvas() {
	centerX = canvas.width / 2
	centerY = canvas.height / 2
	shapeSize = Math.min(canvas.width, canvas.height) / 8
}

function mix(start, end, amount) {
	return start + (end - start) * amount
}

function getSeconds(dt) {
	const seconds = dt > 1 ? dt / 1000 : dt

	return Math.min(Math.max(seconds || 0, 0), 0.1)
}

// easeOutBack
function easeBirth(t) {
	const c1 = introOvershoot
	const c3 = c1 + 1
	const p = t - 1

	return 1 + c3 * p * p * p + c1 * p * p
}

function getStripPoint(pointNumber) {
	const stripLength = shapeSize * 1.5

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

function mouseIsOnTip(mouseX, mouseY) {
	const tip = getStripPoint(totalPoints - 1)

	return mouseIsOnStrip(mouseX) && mouseY < tip.y + shapeSize
}

function mouseIsOnOne(mouseX, mouseY) {
	const oneTop = centerY - shapeSize * 2
	const oneBottom = oneTop + shapeSize * 4

	return (
		Math.abs(mouseX - centerX) < shapeSize * 1.2 &&
		mouseY > oneTop - shapeSize * 0.5 &&
		mouseY < oneBottom + shapeSize * 0.5
	)
}

function updateIntro(dt) {
	if (introDone) {
		return
	}

	introTime += getSeconds(dt)

	const t = Math.min(
		1,
		Math.max(0, (introTime - introDelay) / introDuration)
	)

	reveal = restReveal * Math.max(0, easeBirth(t))
	targetReveal = reveal

	// звук в момент, когда палочка начинает выезжать сверху
	if (!birthPlayed && reveal >= birthSoundReveal) {
		birthPlayed = true
		birthSound.play({ volume: 1, rate: 1 })
	}

	if (t >= 1) {
		introDone = true
		reveal = restReveal
		targetReveal = restReveal
	}
}

function placeInCenter() {
	isDragging = false
	isPlaced = true

	targetProgress = 1
	targetReveal = 1

	// звук, когда единица встала на место
	connectionSound.play({ volume: 1, rate: 1 })
}

function updateTarget(mouseY) {
	const dragNeeded = shapeSize * 3
	const revealNeeded = shapeSize * 2
	let dragDistance = mouseY - dragStartY

	if (dragDistance < 0) {
		dragDistance = 0
	}

	targetProgress = dragDistance / dragNeeded

	let revealAmount = dragDistance / revealNeeded

	if (revealAmount > 1) {
		revealAmount = 1
	}

	targetReveal = mix(restReveal, 1, revealAmount)

	if (targetProgress >= 1) {
		targetProgress = 1

		placeInCenter()
	}
}

function startLeaving() {
	isLeaving = true
	exitOffset = 0
	exitSpeed = 0

	// звук, когда единица улетает вверх/вниз
	whooshSound.play({ volume: 0.3, rate: 1 })
}

function handleInput() {
	const isPressed = input.isPressed()

	if (isPressed && !wasPressed && !isLeaving) {
		const x = input.getX()
		const y = input.getY()

		if (isPlaced) {

			if (mouseIsOnOne(x, y)) {
				startLeaving()
			}
		} else if (introDone && mouseIsOnTip(x, y)) {
			isDragging = true
			dragStartY = y
		}
	}

	if (isPressed && isDragging) {
		updateTarget(input.getY())
	}

	if (!isPressed && wasPressed && isDragging) {

		isDragging = false
		targetProgress = 0
		targetReveal = restReveal
	}

	wasPressed = isPressed
}

function updateProgress() {
	if (isPlaced) {

		placedVelocity += (1 - progress) * placedStiffness
		placedVelocity *= placedDamping
		progress += placedVelocity

		if (
			Math.abs(1 - progress) < 0.0005 &&
			Math.abs(placedVelocity) < 0.0005
		) {
			progress = 1
			placedVelocity = 0
		}
	} else {
		const before = progress

		progress += (targetProgress - progress) * easing


		placedVelocity = progress - before
	}

	reveal += (targetReveal - reveal) * easing
}

function updateExit(dt) {
	if (!isLeaving) {
		return
	}

	const outOfScreen = centerY + shapeSize * 3

	if (exitOffset < outOfScreen) {
		exitSpeed += shapeSize * exitAcceleration
		exitOffset += exitSpeed
		return
	}

	// единица уже за экраном, ждём перед переходом
	finishWait += getSeconds(dt)

	if (finishWait >= finishDelay && !hasFinished) {
		hasFinished = true
		finish()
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
	updateIntro(dt)
	updateProgress()
	updateExit(dt)
	drawBackground()

	if (reveal <= 0.001 && !isDragging && !isLeaving) {
		return
	}

	ctx.save()
	ctx.translate(0, -exitOffset)
	drawShape()
	ctx.restore()
}

window.addEventListener("resize", resizeCanvas)

resizeCanvas()
run(update)