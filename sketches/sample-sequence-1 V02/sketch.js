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

const slimeColor = "#3edf1f"

const thickness = [1, 1, 1, 1.06, 0.95, 1.08, 1, 0.93, 1.05, 0.98, 1.06, 1.14]

let slimePath = null
let slimeKey = ""

function clamp01(value) {
	return value < 0 ? 0 : value > 1 ? 1 : value
}

function smoothstep(amount) {
	const t = clamp01(amount)
	return t * t * (3 - 2 * t)
}

function smoothMin(a, b, k) {
	const h = Math.max(k - Math.abs(a - b), 0) / k
	return Math.min(a, b) - h * h * k * 0.25
}

function getShapePoints() {
	const points = []

	for (let i = 0; i < totalPoints; i++) {
		const stripPoint = getStripPoint(i)
		const onePoint = getOnePoint(i)

		points.push({
			x: mix(stripPoint.x, onePoint.x, progress),
			y: mix(stripPoint.y, onePoint.y, progress)
		})
	}

	return points
}

function buildSlimePath(points) {
	const path = new Path2D()

	if (shapeSize <= 0) {
		return path
	}

	const baseRadius = shapeSize * mix(0.3, 0.25, progress)
	const radii = thickness.map(value => value * baseRadius)

	const apex = points[2]
	const tip = points[0]
	const last = totalPoints - 1

	const tipRadius = radii[2] * mix(0.5, 0.85, smoothstep(progress))
	const blend = shapeSize * 0.3

	const flagX = tip.x - apex.x
	const flagY = tip.y - apex.y
	const flagLength2 = flagX * flagX + flagY * flagY

	function stemRadiusAt(y) {
		if (y <= points[2].y) return radii[2]
		if (y >= points[last].y) return radii[last]

		let j = 2
		while (j < last - 1 && y > points[j + 1].y) {
			j++
		}

		const span = points[j + 1].y - points[j].y || 1e-6
		return mix(radii[j], radii[j + 1], smoothstep((y - points[j].y) / span))
	}

	function field(x, y) {
		const dx = x - apex.x
		let stem

		if (y < points[2].y) {
			stem = Math.hypot(dx, y - points[2].y) - radii[2]
		} else if (y > points[last].y) {
			stem = Math.hypot(dx, y - points[last].y) - radii[last]
		} else {
			stem = Math.abs(dx) - stemRadiusAt(y)
		}

		let h = 0
		if (flagLength2 > 1e-6) {
			h = clamp01(((x - apex.x) * flagX + (y - apex.y) * flagY) / flagLength2)
		}

		const ex = x - (apex.x + flagX * h)
		const ey = y - (apex.y + flagY * h)
		const flag = Math.hypot(ex, ey) - mix(radii[2], tipRadius, smoothstep(h))

		return smoothMin(stem, flag, blend)
	}

	const cell = Math.max(2, shapeSize * 0.035)
	const pad = baseRadius * Math.max(...thickness) + blend * 0.3 + cell * 3

	let minX = Infinity
	let minY = Infinity
	let maxX = -Infinity
	let maxY = -Infinity

	for (const point of points) {
		minX = Math.min(minX, point.x)
		minY = Math.min(minY, point.y)
		maxX = Math.max(maxX, point.x)
		maxY = Math.max(maxY, point.y)
	}

	minX -= pad
	minY -= pad
	maxX += pad
	maxY += pad

	const nx = Math.ceil((maxX - minX) / cell) + 1
	const ny = Math.ceil((maxY - minY) / cell) + 1
	const values = new Float32Array(nx * ny)

	for (let j = 0; j < ny; j++) {
		for (let i = 0; i < nx; i++) {
			values[j * nx + i] = field(minX + i * cell, minY + j * cell)
		}
	}

	const neighbours = new Map()

	function link(a, b) {
		if (!neighbours.has(a)) neighbours.set(a, [])
		if (!neighbours.has(b)) neighbours.set(b, [])
		neighbours.get(a).push(b)
		neighbours.get(b).push(a)
	}

	for (let j = 0; j < ny - 1; j++) {
		for (let i = 0; i < nx - 1; i++) {
			const index = j * nx + i
			const a = values[index]
			const b = values[index + 1]
			const c = values[index + nx + 1]
			const d = values[index + nx]

			const mask =
				(a < 0 ? 1 : 0) | (b < 0 ? 2 : 0) | (c < 0 ? 4 : 0) | (d < 0 ? 8 : 0)

			if (mask === 0 || mask === 15) continue

			const top = index * 2
			const bottom = (index + nx) * 2
			const left = index * 2 + 1
			const right = (index + 1) * 2 + 1

			switch (mask) {
				case 1:
				case 14:
					link(left, top)
					break
				case 2:
				case 13:
					link(top, right)
					break
				case 3:
				case 12:
					link(left, right)
					break
				case 4:
				case 11:
					link(right, bottom)
					break
				case 6:
				case 9:
					link(top, bottom)
					break
				case 7:
				case 8:
					link(left, bottom)
					break
				case 5:
				case 10: {
					const centerInside = a + b + c + d < 0
					const joined = (mask === 5) === centerInside
					if (joined) {
						link(top, right)
						link(left, bottom)
					} else {
						link(left, top)
						link(right, bottom)
					}
					break
				}
			}
		}
	}

	function edgePoint(id) {
		const vertical = id & 1
		const index = id >> 1
		const i = index % nx
		const j = (index - i) / nx
		const v0 = values[index]
		const v1 = vertical ? values[index + nx] : values[index + 1]
		const t = v0 / (v0 - v1)

		return {
			x: minX + (i + (vertical ? 0 : t)) * cell,
			y: minY + (j + (vertical ? t : 0)) * cell
		}
	}

	const visited = new Set()

	for (const startId of neighbours.keys()) {
		if (visited.has(startId)) continue

		const loop = []
		let current = startId

		while (current !== undefined && !visited.has(current)) {
			visited.add(current)
			loop.push(edgePoint(current))
			current = neighbours.get(current).find(id => !visited.has(id))
		}

		if (loop.length < 3) continue

		const count = loop.length
		const first = loop[count - 1]
		path.moveTo((first.x + loop[0].x) / 2, (first.y + loop[0].y) / 2)

		for (let i = 0; i < count; i++) {
			const point = loop[i]
			const next = loop[(i + 1) % count]
			path.quadraticCurveTo(
				point.x,
				point.y,
				(point.x + next.x) / 2,
				(point.y + next.y) / 2
			)
		}

		path.closePath()
	}

	return path
}

function drawShape() {
	const key = progress.toFixed(5) + "|" + centerX + "|" + centerY + "|" + shapeSize

	if (key !== slimeKey) {
		slimePath = buildSlimePath(getShapePoints())
		slimeKey = key
	}

	ctx.fillStyle = slimeColor
	ctx.fill(slimePath)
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