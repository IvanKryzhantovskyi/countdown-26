import { createEngine } from "countdown-engine"

const { renderer, run, finish, audio } = createEngine()
const { ctx, canvas } = renderer

const birthSound = await audio.load("birth.mp3")

const WIDTH = 75
const DRAW_SPEED = 1000
const RETRACT_SPEED = 1400
const ROLL_SPEED = 1400
const SCALE = 2
const BEND = 0.35
const STEP = 3
const TAIL_RATIO = 1.2
const MIN_TAIL = WIDTH * 2

const INTRO_DELAY = 0.3
let introTime = 0

const DOT_BIRTH_DURATION = 0.45 // from zero to full size
const DOT_BIRTH_OVERSHOOT = 1.8 // overshoots the size

let state = "idle"
let held = false
let rolling = false
let activePointer = null
let points = []
let cum = []
let total = 0
let head = 0
let tail = 0
let last = performance.now()

let cursorActive = false
let cursorX = 0
let cursorY = 0
let dotProgress = 0
let silentRebirth = false

// --- звуки ленты через Web Audio API: цикл + мгновенная остановка ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)()

async function loadBuffer(url) {
  const res = await fetch(url)
  return audioCtx.decodeAudioData(await res.arrayBuffer())
}

const expandBuffer = await loadBuffer("expand.mp3")
const expandReverseBuffer = await loadBuffer("expand_reverse.mp3")

// какой участок файла крутить по кругу (в секундах)
const LOOP_START = 0.5
const LOOP_END = 1.5
const FADE = 0.03 // короткое затухание, чтобы не было щелчка при остановке
const EXPAND_VOLUME = 0.3        // громкость expand (0 = тишина, 1 = как в файле)
const EXPAND_REVERSE_VOLUME = 0.3 // громкость expand_reverse

let current = null

function stopSounds() {
  if (!current) return

  const { src, gain } = current
  const t = audioCtx.currentTime

  gain.gain.cancelScheduledValues(t)
  gain.gain.setValueAtTime(gain.gain.value, t)
  gain.gain.linearRampToValueAtTime(0, t + FADE)
  src.stop(t + FADE)

  current = null
}

function switchSound(buffer, volume = 1) {
  stopSounds()

  if (audioCtx.state === "suspended") audioCtx.resume()

  const src = audioCtx.createBufferSource()
  const gain = audioCtx.createGain()
  const t = audioCtx.currentTime

  src.buffer = buffer
  src.loop = true
  src.loopStart = Math.min(LOOP_START, buffer.duration)
  src.loopEnd = Math.min(LOOP_END, buffer.duration)

  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(volume, t + FADE)

  src.connect(gain).connect(audioCtx.destination)
  src.start(0)

  current = { src, gain }
}

canvas.style.touchAction = "none"

const curves = [
  [[-90, -130], [10, -210], [145, -170], [110, -75]],
  [[110, -75], [85, -25], [25, -15], [-15, 0]],
  [[-15, 0], [85, -25], [155, 65], [100, 140]],
  [[100, 140], [40, 215], [-65, 175], [-105, 125]]
]

const bezier = ([a, b, c, d], t) => {
  const u = 1 - t, A = u ** 3, B = 3 * u * u * t, C = 3 * u * t * t, D = t ** 3

  return {
    x: A * a[0] + B * b[0] + C * c[0] + D * d[0],
    y: A * a[1] + B * b[1] + C * c[1] + D * d[1]
  }
}

const sample = (c, n) =>
  Array.from({ length: n }, (_, i) => bezier(c, (i + 1) / n))

function resample(pts) {
  const out = pts.reduce((acc, p) => {
    const q = acc[acc.length - 1]
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) >= STEP) acc.push(p)
    return acc
  }, [])

  const lastPoint = pts[pts.length - 1]
  if (lastPoint && out[out.length - 1] !== lastPoint) out.push(lastPoint)

  return out
}

function pathLength(pts) {
  let sum = 0
  for (let i = 1; i < pts.length; i++) {
    sum += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
  }
  return sum
}

function trimToLength(pts, maxLen) {
  const out = [pts[0]]
  let sum = 0

  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)

    if (sum + seg >= maxLen) {
      const t = seg === 0 ? 0 : (maxLen - sum) / seg
      out.push({
        x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t,
        y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t
      })
      return out
    }

    sum += seg
    out.push(pts[i])
  }

  return out
}

function ribbon(from, to, tangent) {
  const dx = to.x - from.x, dy = to.y - from.y
  const len = Math.hypot(dx, dy)
  const bend = BEND * (Math.random() < 0.5 ? -1 : 1)
  const tl = Math.hypot(tangent[0], tangent[1]) || 1

  return sample([
    [from.x, from.y],
    [from.x + dx * 0.3 - dy * bend, from.y + dy * 0.3 + dx * bend],
    [to.x - tangent[0] / tl * len * 0.35, to.y - tangent[1] / tl * len * 0.35],
    [to.x, to.y]
  ], Math.max(2, Math.ceil(len * 2)))
}

function buildPath(start) {
  const cx = canvas.width / 2
  const cy = canvas.height / 2
  const abs = c => c.map(([x, y]) => [cx + x * SCALE, cy + y * SCALE])

  const digit = curves.flatMap(c => sample(abs(c), 300))

  const first = abs(curves[0])
  const tangent = [first[1][0] - first[0][0], first[1][1] - first[0][1]]

  const lead = resample([start, ...ribbon(start, digit[0], tangent)])
  const leadLength = pathLength(lead)
  const tailLength = Math.max(MIN_TAIL, leadLength * TAIL_RATIO)

  const body = resample([...lead, ...digit])

  const hook = abs([
    [-105, 125],
    [-125, 100],
    [-110, 75],
    [-55, 78]
  ])

  const p0 = hook[3]
  const dirX = hook[3][0] - hook[2][0]
  const dirY = hook[3][1] - hook[2][1]
  const dl = Math.hypot(dirX, dirY) || 1
  const ux = dirX / dl, uy = dirY / dl
  const R = tailLength * 1.5

  const sweep = [
    p0,
    [p0[0] + ux * R * 0.4, p0[1] + uy * R * 0.4],
    [p0[0] + R * 0.6, p0[1] + R * 0.3],
    [p0[0] + R, p0[1] - R * 0.05]
  ]

  const full = resample([
    ...sample(hook, 120),
    ...sample(sweep, 400)
  ])

  const extension = trimToLength([{ x: body[body.length - 1].x, y: body[body.length - 1].y }, ...full], tailLength).slice(1)

  return [...body, ...extension]
}

function setPath(pts) {
  points = pts
  cum = [0]

  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  }

  total = cum[cum.length - 1]
}

const pos = e => {
  const r = canvas.getBoundingClientRect()
  return {
    x: (e.clientX - r.left) * canvas.width / r.width,
    y: (e.clientY - r.top) * canvas.height / r.height
  }
}

// store the cursor position
function trackCursor(e) {
  const p = pos(e)

  cursorX = p.x
  cursorY = p.y

  if (!cursorActive) {
    cursorActive = true

    // курсор зашёл заново: это новое появление, со звуком
    if (state === "idle") {
      dotProgress = 0
      silentRebirth = false
    }
  }
}

canvas.addEventListener("pointermove", trackCursor)

canvas.addEventListener("pointerleave", () => {
  cursorActive = false

  // сбрасываем точку только когда линии нет
  if (state === "idle") {
    dotProgress = 0
    silentRebirth = false
  }
})

canvas.addEventListener("pointerdown", e => {
  if (held) return

  trackCursor(e)

  activePointer = e.pointerId
  try { canvas.setPointerCapture(e.pointerId) } catch (_) { }

  if (state === "idle") {
    setPath(buildPath(pos(e)))
    head = 0
    tail = 0
    rolling = false
    state = "active"
  }

  held = true

  // лента заполняется: играем expand
  if (state === "active" && !rolling) switchSound(expandBuffer, EXPAND_VOLUME)
})

function release(e) {
  if (!held) return
  if (e && e.pointerId !== activePointer) return

  held = false
  activePointer = null

  // лента начала сворачиваться: переключаемся на expand_reverse
  if (state === "active" && !rolling) switchSound(expandReverseBuffer, EXPAND_REVERSE_VOLUME)
}

canvas.addEventListener("pointerup", release)
canvas.addEventListener("pointercancel", release)
canvas.addEventListener("pointerleave", release)
window.addEventListener("pointerup", release)
window.addEventListener("pointercancel", release)

function reset() {
  stopSounds()

  points = []
  cum = []
  total = 0
  head = 0
  tail = 0
  rolling = false
  held = false
  activePointer = null
  state = "idle"

  dotProgress = 0
  silentRebirth = true
}

// easeOutBack
function easeBirth(t) {
  const c1 = DOT_BIRTH_OVERSHOOT
  const c3 = c1 + 1
  const p = t - 1

  return 1 + c3 * p * p * p + c1 * p * p
}

function getDotScale() {
  return Math.max(0, easeBirth(dotProgress))
}

function updateDot(dt) {
  introTime += dt

  if (
    state === "active" ||
    (introTime >= INTRO_DELAY && cursorActive)
  ) {
    if (dotProgress === 0 && !silentRebirth) {
      const activated = navigator.userActivation
        ? navigator.userActivation.hasBeenActive
        : true

      if (activated) {
        birthSound.play({ volume: 1, rate: 1 })
      }
    }

    dotProgress = Math.min(1, dotProgress + dt / DOT_BIRTH_DURATION)
  }
}

function dot(p, radius = WIDTH / 2) {
  ctx.beginPath()
  ctx.arc(p.x, p.y, radius, 0, Math.PI * 2)
  ctx.fill()
}

function stroke(pts) {
  if (!pts.length) return

  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  pts.forEach(p => ctx.lineTo(p.x, p.y))
  ctx.stroke()
}


function update(dt) {
  if (state !== "active") return

  if (rolling) {
    tail += ROLL_SPEED * dt


    // NEXT
    if (tail >= total) {
      console.log("FINISH")

      stopSounds()
      state = "finished"
      points = []

      finish()
      return
    }

    return
  }

  if (held) {
    head = Math.min(total, head + DRAW_SPEED * dt)

    if (head >= total) {
      // лента заполнилась и сворачивается сама: играем expand_reverse
      rolling = true
      switchSound(expandReverseBuffer, EXPAND_REVERSE_VOLUME)
    }
  } else {
    head -= RETRACT_SPEED * dt

    if (head <= 0) reset()
  }
}

function pointAt(d) {
  if (d <= 0) return points[0]
  if (d >= total) return points[points.length - 1]

  let lo = 1, hi = points.length - 1

  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (cum[mid] >= d) hi = mid
    else lo = mid + 1
  }

  const span = cum[lo] - cum[lo - 1]
  const f = span === 0 ? 0 : (d - cum[lo - 1]) / span
  const a = points[lo - 1], b = points[lo]

  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }
}

function visiblePoints() {
  const out = [pointAt(tail)]

  for (let k = 0; k < points.length; k++) {
    if (cum[k] > tail && cum[k] < head) out.push(points[k])
  }

  out.push(pointAt(head))

  return out
}

run(() => {
  const now = performance.now()
  const dt = Math.min((now - last) / 1000, 0.05)
  last = now

  update(dt)
  updateDot(dt)

  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  // before the click a point is created and follows the cursor
  if (state === "idle") {
    if (cursorActive) {
      ctx.fillStyle = "black"
      dot({ x: cursorX, y: cursorY }, WIDTH / 2 * getDotScale())
    }

    return
  }

  if (state !== "active") return

  if (points.length === 0) return

  // click while the dot is still growing, it expands to its full size
  const scale = getDotScale()

  ctx.fillStyle = ctx.strokeStyle = "black"
  ctx.lineWidth = Math.max(0.01, WIDTH * scale)
  ctx.lineCap = ctx.lineJoin = "round"

  const visible = visiblePoints()

  if (visible.length > 0) {
    dot(visible[0], WIDTH / 2 * scale)
    stroke(visible)
  }
})