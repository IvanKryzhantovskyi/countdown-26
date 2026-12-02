const SLIME_COLOR = "#00ff11"
const DRIP_COUNT = 8

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = t => (t = clamp(t)) * t * (3 - 2 * t)
const rand = (a, b) => a + Math.random() * (b - a)

document.documentElement.style.cssText =
	document.body.style.cssText = "margin:0;height:100%;overflow:hidden;background:#000"

const canvas = document.createElement("canvas")
const ctx = canvas.getContext("2d")

const tint = document.createElement("div")
tint.style.cssText = `position:fixed;inset:0;pointer-events:none;
	background:${SLIME_COLOR};mix-blend-mode:multiply`

document.body.append(canvas, tint)


let w, h, s, dpr, pad, anchor
let drips = []
let time = 0
let progress = 0
let target = 0

function resetDrip(d, first) {
	return Object.assign(d, {
		x: ((d.i + rand(0.15, 0.85)) / DRIP_COUNT) * w,
		r: rand(0.16, 0.3) * s,
		depth: rand(0.9, 1.7) * s,
		dur: rand(2.5, 5.5),
		age: first ? -rand(0, 8) : -rand(1, 6),
		k: 0,
		y: anchor,
		vy: 0,
		falling: false
	})
}

function resize() {
	w = innerWidth
	h = innerHeight
	s = Math.min(w, h) / 8
	anchor = s * 0.3
	dpr = Math.min(devicePixelRatio || 1, 2)

	const blur = s * 0.08
	pad = Math.ceil(blur * 3)

	canvas.width = Math.round((w + pad * 2) * dpr)
	canvas.height = Math.round((h + pad * 2) * dpr)

	canvas.style.cssText = `position:fixed;left:${-pad}px;top:${-pad}px;
		width:${w + pad * 2}px;height:${h + pad * 2}px;touch-action:none;
		filter:blur(${blur}px) contrast(15)`

	drips = Array.from({ length: DRIP_COUNT }, (_, i) => resetDrip({ i }, true))
}


function update(dt) {
	time += dt
	progress += (target - progress) * (1 - 0.9 ** (dt * 60))

	for (const d of drips) {
		d.age += dt
		if (d.age < 0) continue

		if (!d.falling) {
			d.k = Math.min(d.age / d.dur, 1)
			d.y = anchor + d.depth * d.k ** 3

			if (d.k === 1) {
				d.falling = true
				d.vy = (3 * d.depth) / d.dur
			}
		} else {
			d.vy += s * 9 * dt
			d.y += d.vy * dt

			if (d.y > h + d.r) resetDrip(d, false)
		}
	}
}

function circle(x, y, r) {
	if (r < 0.5) return
	ctx.beginPath()
	ctx.arc(x, y, r, 0, Math.PI * 2)
	ctx.fill()
}

function line(x1, y1, x2, y2, r) {
	if (r < 0.5) return
	ctx.lineWidth = r * 2
	ctx.beginPath()
	ctx.moveTo(x1, y1)
	ctx.lineTo(x2, y2)
	ctx.stroke()
}

function draw() {
	ctx.setTransform(dpr, 0, 0, dpr, pad * dpr, pad * dpr)

	ctx.fillStyle = "#000"
	ctx.fillRect(-pad, -pad, w + pad * 2, h + pad * 2)

	ctx.fillStyle = ctx.strokeStyle = "#fff"
	ctx.lineCap = "round"

	ctx.fillRect(-pad, -pad, w + pad * 2, pad + s * 0.05)

	for (let x = -pad, i = 0; x < w + pad + s * 0.5; x += s * 0.5, i++) {
		circle(
			x,
			s * 0.05 + Math.sin(time * 0.8 + i * 0.7) * s * 0.03,
			s * 0.45 * (1 + 0.2 * Math.sin(i * 0.9) + 0.12 * Math.sin(i * 2.3 + 1))
		)
	}

	for (const d of drips) {
		if (d.age < 0) continue

		if (!d.falling) {
			line(d.x, anchor, d.x, d.y, d.r * (1 - d.k) * 0.5) // тонкая шейка
			circle(d.x, d.y, d.r * (0.4 + 0.6 * d.k))
		} else {
			circle(d.x, d.y, d.r)
		}
	}

	if (progress > 0.002) {
		const p = progress
		const cx = w / 2
		const top = h / 2 - s * 2
		const r0 = s * 0.27
		const lerp = (a, b) => a + (b - a) * p

		const yTop = lerp(anchor, top)
		const yBottom = lerp(anchor, top + s * 4)
		const thick = r0 * smooth(p / 0.2)

		line(cx, yTop, cx, yBottom, thick)
		circle(cx, yBottom, thick * 1.2)

		line(
			cx, yTop,
			cx - s * 0.8 * p, lerp(anchor, top + s * 0.6),
			r0 * 0.7 * smooth((p - 0.15) / 0.2)
		)
	}
}

let last = performance.now()

function frame(now) {
	const dt = Math.min((now - last) / 1000, 0.05)
	last = now

	update(dt)
	draw()

	requestAnimationFrame(frame)
}

let startY = null

canvas.onpointerdown = e => {
	if (Math.abs(e.clientX - w / 2) < s * 1.5) {
		startY = e.clientY
		canvas.setPointerCapture(e.pointerId)
	}
}

canvas.onpointermove = e => {
	if (startY !== null) target = clamp((e.clientY - startY) / (s * 3))
}

canvas.onpointerup = canvas.onpointercancel = () => {
	startY = null
	target = 0
}

addEventListener("resize", resize)

resize()
requestAnimationFrame(frame)