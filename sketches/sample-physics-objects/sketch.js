import { createEngine } from "countdown-engine"

const { renderer, input, math, run, finish, } = createEngine()
const { ctx, canvas } = renderer


// PARAMETERS
// play with these values to change how the simulation feels

// Pair high damping values with high force
// values to create predictable object movement.
// Lower damping can make objects feel more dynamic,
// but is harder to keep under control.


const avoidStrength = 40     // how strongly objects push each other apart

const mouseRadius = 150      // size of the mouse area
const mouseStrength = 60     // how strongly the mouse pushes objects

// velocity loss per second (air friction)
// 0 = no damping, keeps moving forever, based on forces
// 0.1 = keeps moving, but stops at some point
// 1 = slows down noticeably
// 3 = a short slide, then stops
// 5 = stops almost immediately
const damping = 3


// PHYSICS OBJECTS
// each object is just plain data: position, velocity and size

const objects = []

function createObject(x, y, radius) {
	const o = {
		x: x,
		y: y,
		vx: 0,
		vy: 0,
		radius: radius,
		isFixed: false
	}
	objects.push(o)
	return o
}


// create some random static objects
for (let i = 0; i < 20; i++) {
	const obj = createObject(
		Math.random() * canvas.width,
		Math.random() * canvas.height,
		50
	)
	obj.isFixed = true
}
// create some random dynamic objects
for (let i = 0; i < 100; i++) {
	createObject(
		Math.random() * canvas.width,
		Math.random() * canvas.height,
		50
	)
}


// LOOP
// first update the physics, then draw

run(update)

function update(deltaTime) {

	// clamp, so a slow frame (or a background tab) doesn't make objects jump
	const dt = Math.min(deltaTime, 1 / 30)

	updatePhysics(dt)
	draw()
}


// PHYSICS

function updatePhysics(dt) {


	// 1. objects avoid each other
	// check every pair once (j starts after i)
	for (let i = 0; i < objects.length; i++) {
		for (let j = i + 1; j < objects.length; j++) {
			const a = objects[i]
			const b = objects[j]

			// two fixed objects can't push each other
			if (a.isFixed && b.isFixed) continue

			const dx = b.x - a.x
			const dy = b.y - a.y
			const distance = math.len(dx, dy)
			const minDistance = a.radius + b.radius

			// not touching: nothing to do
			if (distance >= minDistance || distance === 0) continue

			// direction from a to b (length 1)
			const nx = dx / distance
			const ny = dy / distance

			// the more they overlap, the stronger the push
			const overlap = minDistance - distance
			let force = overlap * avoidStrength * dt

			// fixed objects don't get pushed, only the other one moves
			// it takes the whole push, so it still separates as fast as two moving objects
			if (a.isFixed || b.isFixed) force *= 2

			if (!a.isFixed) {
				a.vx -= nx * force
				a.vy -= ny * force
			}
			if (!b.isFixed) {
				b.vx += nx * force
				b.vy += ny * force
			}
		}
	}

	// 2. the mouse pushes objects away
	if (input.hasStarted()) {
		const mouseX = input.getX()
		const mouseY = input.getY()

		for (const o of objects) {
			if (o.isFixed) continue

			const dx = o.x - mouseX
			const dy = o.y - mouseY
			const distance = math.len(dx, dy)
			const minDistance = o.radius + mouseRadius

			if (distance >= minDistance || distance === 0) continue

			// direction from mouse to object (length 1)
			const nx = dx / distance
			const ny = dy / distance

			const overlap = minDistance - distance
			const force = overlap * mouseStrength * dt

			o.vx += nx * force
			o.vy += ny * force
		}
	}

	// 3. move objects
	for (const o of objects) {
		if (o.isFixed) continue

		// damping: slow down over time
		const dampingFactor = Math.exp(-damping * dt)
		o.vx *= dampingFactor
		o.vy *= dampingFactor

		// velocity changes position
		o.x += o.vx * dt
		o.y += o.vy * dt
	}

	// 4. keep objects inside the canvas (bounce off the edges)
	for (const o of objects) {
		if (o.isFixed) continue

		if (o.x < o.radius) {
			o.x = o.radius
			o.vx = Math.abs(o.vx)
		}
		if (o.x > canvas.width - o.radius) {
			o.x = canvas.width - o.radius
			o.vx = -Math.abs(o.vx)
		}
		if (o.y < o.radius) {
			o.y = o.radius
			o.vy = Math.abs(o.vy)
		}
		if (o.y > canvas.height - o.radius) {
			o.y = canvas.height - o.radius
			o.vy = -Math.abs(o.vy)
		}
	}
}


// DRAWING
// only reads the objects, never changes them

function draw() {
	ctx.fillStyle = "white"
	ctx.fillRect(0, 0, canvas.width, canvas.height)

	for (const o of objects) {
		ctx.fillStyle = o.isFixed ? "black" : "red"
		ctx.beginPath()
		ctx.arc(o.x, o.y, o.radius, 0, Math.PI * 2)
		ctx.fill()
	}

	// mouse area
	if (input.hasStarted()) {
		ctx.strokeStyle = "black"
		ctx.lineWidth = 2
		ctx.beginPath()
		ctx.arc(input.getX(), input.getY(), mouseRadius, 0, Math.PI * 2)
		ctx.stroke()
	}
}
