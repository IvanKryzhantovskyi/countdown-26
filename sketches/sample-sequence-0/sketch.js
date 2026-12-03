import { createEngine } from "countdown-engine"

const { renderer, run, finish } = createEngine()
const { ctx, canvas } = renderer

/* ==========================================================================
   ZERO / TYPOGRAPHIC FUNNEL

   Lifecycle
     1. A black zero sweeps itself in on white.
     2. Press + hold on the zero -> it opens into a funnel lined with ZERO.
     3. Release -> energy fades, the funnel folds back into one zero, which
        shrinks and fades away.
     4. When fully gone -> finish() (once).

   The funnel is projected by hand on Canvas 2D:
     - Rows of continuous text ("ZEROZEROZERO...") wrap around a flared tube.
       Every letter is a set of polygons whose vertices are mapped to
       (angle, depth) -> 3D -> screen, so letters get true perspective.
     - The camera tilts as the portal opens: the far end of the tube slides
       below the screen, so you only see the rows curving away, never the end.
     - The tube flares towards the viewer, so the text sweeps out and around
       the foreground.
   ========================================================================== */

/* ---------- constants ---------------------------------------------------- */

const TAU = Math.PI * 2

// Base zero in units of S (S = min(w, h) / 8): outer 1.3 x 2.0, stroke 0.5
const ZERO_RX = 1.05
const ZERO_RY = 1.75
const ZERO_STROKE = 0.5

// Timing (seconds)
const INTRO_DELAY = 0.3
const INTRO_TIME = 1.6
const VANISH_TIME = 0.9
const OPEN_OMEGA = 2.2
const CLOSE_OMEGA = 3.0

// Tunnel geometry (world units)
const ROW_H = 0.22 // depth of one row of text
const ROW_FILL = 0.92 // letters fill this much of a row (thin black bands)
const Z_MIN = 0.5 // nearer rows are never on screen
const Z_FAR = 13 // rows fade out before this
const WORDS_PER_ROW = 8 // continuous: ZEROZERO... all the way round
const ROUND_AT_FULL_OPEN = 0.63 // tunnel is round (~1.05) when fully open
const TILT_Y = 0.68 // end of the tube sits this far (x screen height) below centre
const TILT_X = 0.4 // cursor shifts it sideways by up to this (x half width)

// Motion
const TRAVEL_SPEED = 0.42 // depth units per second at full energy
const SPIN_SPEED = 0.28 // rad/s at full energy




let introClock = 0

/* ---------- palette ------------------------------------------------------ */

const LUM_MAX = 96
const LUMS = Array.from({ length: LUM_MAX + 1 }, (_, i) => {
  const g = Math.round((255 * i) / LUM_MAX)
  return `rgb(${g},${g},${g})`
})

/* ---------- helpers ------------------------------------------------------ */

const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x)
const lerp = (a, b, t) => a + (b - a) * t

function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

const easeOutCubic = t => 1 - Math.pow(1 - t, 3)
const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

function hash01(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

// flares strongly towards the viewer (trumpet), nearly straight far away
const funnelRadius = z => 0.62 + 0.75 * Math.exp(-z / 3.2)

/* ==========================================================================
   LETTER OUTLINES (built once)

   Each letter lives in a box: height 1 (y: 0 = far side, 1 = near side),
   width ~0.5-0.7. Strokes are 0.2 thick with round ends. Every polygon is
   wound the same way (holes the other way), so filling with the non-zero rule
   gives the union of all the pieces.
   ========================================================================== */

const SW = 0.2 // stroke width
const HS = SW / 2

function capsule(x1, y1, x2, y2, rad, cap) {
  const a = Math.atan2(y2 - y1, x2 - x1)
  const pts = []

  for (let i = 0; i <= cap; i++) {
    const t = a + Math.PI / 2 + (Math.PI * i) / cap
    pts.push([x1 + rad * Math.cos(t), y1 + rad * Math.sin(t)])
  }

  for (let i = 0; i <= cap; i++) {
    const t = a - Math.PI / 2 + (Math.PI * i) / cap
    pts.push([x2 + rad * Math.cos(t), y2 + rad * Math.sin(t)])
  }

  return pts
}

// Soft rounded-rectangle ring (superellipse): outer ccw, inner (hole) cw
function softRing(cx, cy, rx, ry, n, p) {
  const e = 2 / p
  const sg = v => (v < 0 ? -1 : 1)
  const outer = [], inner = []

  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU
    const c = Math.cos(t), s = Math.sin(t)
    outer.push([
      cx + rx * sg(c) * Math.pow(Math.abs(c), e),
      cy + ry * sg(s) * Math.pow(Math.abs(s), e)
    ])
  }

  for (let i = 0; i < n; i++) {
    const t = -(i / n) * TAU
    const c = Math.cos(t), s = Math.sin(t)
    inner.push([
      cx + (rx - SW) * sg(c) * Math.pow(Math.abs(c), e),
      cy + (ry - SW) * sg(s) * Math.pow(Math.abs(s), e)
    ])
  }

  return [outer, inner]
}

// Insert points so that no edge is longer than maxLen (keeps curves smooth
// once the letter is bent around the tunnel)
function subdivide(poly, maxLen) {
  const out = []

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const parts = Math.max(1, Math.ceil(len / maxLen))

    for (let k = 0; k < parts; k++) {
      const t = k / parts
      out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)])
    }
  }

  return out
}

// Letter definitions -> arrays of polygons for a given level of detail
function letterPolys(ch, cap, ringN, maxLen) {
  const polys = []
  const cp = (a, b, c, d) => polys.push(capsule(a, b, c, d, HS, cap))

  if (ch === "Z") {
    cp(HS, 1 - HS, 0.58 - HS, 1 - HS)
    cp(0.58 - HS, 1 - HS, HS, HS)
    cp(HS, HS, 0.58 - HS, HS)
  } else if (ch === "E") {
    cp(HS, HS, HS, 1 - HS)
    cp(HS, 1 - HS, 0.5 - HS, 1 - HS)
    cp(HS, 0.5, 0.42 - HS, 0.5)
    cp(HS, HS, 0.5 - HS, HS)
  } else if (ch === "R") {
    cp(HS, HS, HS, 1 - HS)
    polys.push(...softRing(0.3, 0.7, 0.3, 0.3, ringN, 2.6))
    cp(0.32, 0.45, 0.5, HS)
  } else {
    polys.push(...softRing(0.34, 0.5, 0.34, 0.5, ringN, 2.6))
  }

  const out = polys.map(p => subdivide(p, maxLen))
  const total = out.reduce((s, p) => s + p.length, 0)
  const x = new Float32Array(total)
  const y = new Float32Array(total)
  const starts = new Int32Array(out.length + 1)

  let k = 0
  out.forEach((poly, i) => {
    starts[i] = k
    poly.forEach(([px, py]) => { x[k] = px; y[k] = py; k++ })
  })
  starts[out.length] = k

  return { x, y, starts, count: out.length }
}

const WORD = "ZERO"
const LETTER_W = { Z: 0.58, E: 0.5, R: 0.6, O: 0.68 }
const LETTER_GAP = 0.16

// 3 levels of detail: big letters are smooth, tiny ones are cheap
const LETTERS = [...WORD].map(ch => ({
  w: LETTER_W[ch],
  lods: [
    letterPolys(ch, 6, 52, 0.07),
    letterPolys(ch, 4, 28, 0.25),
    letterPolys(ch, 2, 14, 9)
  ]
}))

// The gap after every letter (also after the last) -> words run on seamlessly
let WORD_W = 0
LETTERS.forEach(l => {
  l.off = WORD_W
  WORD_W += l.w + LETTER_GAP
})

/* ---------- state -------------------------------------------------------- */

let W = 0, H = 0, cx = 0, cy = 0, S = 0
let qMax = 6

let held = false
let started = false
let finished = false
let activePointer = null

let appear = 0
let open = 0
let openVel = 0
let energy = 0
let vanish = 0

let clock = 0
let travel = 0
let spin = 0

let pointerX = 0, pointerY = 0
let viewX = 0, viewY = 0 // fast smoothed cursor (distortion)
let massX = 0, massY = 0 // slow smoothed cursor (camera axis, "mass")

let portalRx = 0, portalRy = 0
let last = performance.now()

/* ---------- sizing ------------------------------------------------------- */

function resizeCanvas() {
  const firstTime = W === 0

  W = canvas.width
  H = canvas.height
  cx = W / 2
  cy = H / 2
  S = Math.min(W, H) / 8

  const outerX = ZERO_RX + ZERO_STROKE / 2
  const outerY = ZERO_RY * ROUND_AT_FULL_OPEN + ZERO_STROKE / 2
  qMax = Math.hypot(W / 2 / (outerX * S), H / 2 / (outerY * S)) * 1.06

  if (firstTime) {
    pointerX = cx
    pointerY = cy
  }
}

/* ---------- input (mouse + touch + pen via pointer events) --------------- */

canvas.style.touchAction = "none"

function updatePointer(e) {
  const r = canvas.getBoundingClientRect()
  pointerX = ((e.clientX - r.left) * canvas.width) / r.width
  pointerY = ((e.clientY - r.top) * canvas.height) / r.height
}

function isOverPortal(x, y) {
  const mx = portalRx * 1.2 + S * 0.5
  const my = portalRy * 1.2 + S * 0.5
  const dx = (x - cx) / mx
  const dy = (y - cy) / my
  return dx * dx + dy * dy <= 1
}

canvas.addEventListener("pointerdown", e => {
  updatePointer(e)

  if (held || finished || appear < 0.85) return
  if (!isOverPortal(pointerX, pointerY)) return

  activePointer = e.pointerId
  try { canvas.setPointerCapture(e.pointerId) } catch (_) { }

  held = true
  started = true
})

canvas.addEventListener("pointermove", e => {
  if (activePointer === null || e.pointerId === activePointer) updatePointer(e)
})

function release(e) {
  if (!held) return
  if (e && e.pointerId !== undefined && e.pointerId !== activePointer) return

  held = false
  activePointer = null
}

canvas.addEventListener("pointerup", release)
canvas.addEventListener("pointercancel", release)
window.addEventListener("pointerup", release)
window.addEventListener("pointercancel", release)
window.addEventListener("blur", () => release())

/* ---------- simulation --------------------------------------------------- */

function step(dt) {
  introClock += dt

  if (introClock >= INTRO_DELAY) {
    appear = Math.min(1, appear + (dt * (held ? 3.5 : 1)) / INTRO_TIME)
  }

  // Critically damped spring: ease-in-out, no overshoot, stable if the user
  // presses / releases quickly.
  const target = held ? 1 : 0
  const w = held ? OPEN_OMEGA : CLOSE_OMEGA
  openVel += (w * w * (target - open) - 2 * w * openVel) * dt
  open += openVel * dt

  if (open < 0) { open = 0; openVel = 0 }
  else if (open > 1) { open = 1; openVel = 0 }

  // Motion energy fades faster than the geometry folds back
  energy += (target - energy) * (1 - Math.exp(-dt * (held ? 1.4 : 2.6)))

  clock += dt * (0.25 + 0.75 * energy)
  travel += dt * TRAVEL_SPEED * energy * (1 + 0.3 * Math.sin(clock * 0.5))
  spin += dt * SPIN_SPEED * energy * (1 + 0.25 * Math.sin(clock * 0.37 + 1.3))

  const tx = Math.max(-1, Math.min(1, (pointerX - cx) / (W * 0.5)))
  const ty = Math.max(-1, Math.min(1, (pointerY - cy) / (H * 0.5)))
  const fast = 1 - Math.exp(-dt * 2.8)
  const slow = 1 - Math.exp(-dt * 1.3)

  viewX += (tx - viewX) * fast
  viewY += (ty - viewY) * fast
  massX += (tx - massX) * slow
  massY += (ty - massY) * slow

  if (started && !held && open < 0.1) {
    vanish = Math.min(1, vanish + dt / VANISH_TIME)
  } else {
    vanish = Math.max(0, vanish - dt / 0.3)
  }

  if (started && !held && vanish >= 1 && !finished) {
    finished = true
    console.log("FINISH 0")
    finish()
  }
}

/* ---------- tunnel ------------------------------------------------------- */

function drawTunnel(unit, roundM, m, vis, clipRx, clipRy) {
  ctx.save()

  // The clip is skipped once the window covers the whole canvas
  const cornerK =
    (W / 2 / clipRx) * (W / 2 / clipRx) + (H / 2 / clipRy) * (H / 2 / clipRy)

  if (cornerK > 0.98) {
    ctx.beginPath()
    ctx.ellipse(cx, cy, clipRx, clipRy, 0, 0, TAU)
    ctx.clip()
  }

  // Projection: screen = centre + f * (world xy) / z
  const fx = unit * 0.94
  const fy = fx * (ZERO_RY / ZERO_RX) * roundM * (1 + 0.15 * viewY * m)
  const fMax = Math.max(fx, fy)

  // Camera tilt: the far end of the tube (vanishing point) slides from the
  // centre to below the screen as the portal opens. Offset on screen is
  // f * slope, so it only affects deep rows; near rows stay put.
  const vpDx = (massX * TILT_X * (W / 2) + 0.04 * W * Math.sin(clock * 0.31)) * m
  const vpDy = (TILT_Y * H + massY * 0.07 * H + 0.02 * H * Math.cos(clock * 0.23)) * m
  const slopeX = vpDx / fx
  const slopeY = vpDy / fy
  const Z_C = 0.3

  const twistAmp = (0.55 + 0.45 * (viewY * 0.5 + 0.5)) * m
  const waveAmt = m * (0.6 + 0.4 * energy)

  const nStart = Math.floor(travel / ROW_H)
  const zr0 = nStart * ROW_H - travel
  const rows = Math.ceil((Z_FAR - zr0) / ROW_H)

  const stepAng = TAU / WORDS_PER_ROW
  const angPerUnit = stepAng / WORD_W

  ctx.globalAlpha = vis

  for (let k = rows; k >= 0; k--) {
    const n = nStart + k
    const zr = zr0 + k * ROW_H
    const zb = zr + ROW_H * (1 + ROW_FILL) * 0.5 // far side of the letters
    const zt = zr + ROW_H * (1 - ROW_FILL) * 0.5 // near side of the letters

    if (zb < Z_MIN) continue

    const zm = (zt + zb) * 0.5
    const rt0 = funnelRadius(zt), rb0 = funnelRadius(zb)
    const radialPx = (fMax * rt0 * (zb - zt)) / (zt * zb)

    if (radialPx < 0.35) continue

    // Light grey near, white further in, fading out at the very end.
    // Rows also fade as they get sub-pixel, so nothing pops.
    const tone = 0.84 + 0.16 * smoothstep(0.8, 5, zm)
    const lumF =
      tone *
      (1 - smoothstep(Z_FAR * 0.62, Z_FAR, zm)) *
      smoothstep(0.35, 1.4, radialPx)

    if (lumF < 0.02) continue

    // Per-row motion: neighbouring rows turn in opposite directions at
    // different speeds, plus a twist travelling down the tube.
    const dir = n % 2 === 0 ? 1 : -1
    const rate = 0.35 + 0.65 * hash01(n + 3)
    const rowAng =
      hash01(n) * TAU +
      dir * rate * spin +
      twistAmp * 0.9 * Math.sin(zm * 0.42 - clock * 0.35)

    const axT = slopeX * (zt - Z_C), axB = slopeX * (zb - Z_C)
    const ayT = slopeY * (zt - Z_C), ayB = slopeY * (zb - Z_C)
    const axM = slopeX * (zm - Z_C), ayM = slopeY * (zm - Z_C)

    // Oblique-view foreshortening: deeper rings are flatter
    const ycT = 1 - 0.32 * m * (1 - Math.exp(-(zt - Z_C) * 0.45))
    const ycB = 1 - 0.32 * m * (1 - Math.exp(-(zb - Z_C) * 0.45))
    const ycM = (ycT + ycB) * 0.5

    let drawn = false
    ctx.beginPath()

    for (let w = 0; w < WORDS_PER_ROW; w++) {
      const thStart = rowAng + w * stepAng

      for (let li = 0; li < LETTERS.length; li++) {
        const L = LETTERS[li]
        const thc = thStart + (L.off + L.w * 0.5) * angPerUnit

        // gentle radial waves (optical distortion), per letter
        const wv =
          1 +
          0.035 * waveAmt * Math.sin(2 * thc + clock * 0.6 + zm * 0.9) +
          0.02 * waveAmt * Math.sin(3 * thc - clock * 0.45 + zm * 0.5)
        const rt = rt0 * wv
        const rb = rb0 * wv
        const rc = (rt + rb) * 0.5

        // Cull letters that are off-screen
        const scx = cx + (fx * (rc * Math.cos(thc) + axM)) / zm
        const scy = cy + (fy * (rc * Math.sin(thc) * ycM + ayM)) / zm
        const widthPx = (fMax * rc * L.w * angPerUnit * 1.2) / zt
        const sizePx = Math.max(widthPx, radialPx)
        const ext = sizePx + 8

        if (scx < -ext || scx > W + ext || scy < -ext || scy > H + ext) continue

        const lod = L.lods[sizePx > 140 ? 0 : sizePx > 26 ? 1 : 2]
        const lx = lod.x, ly = lod.y, starts = lod.starts

        for (let p = 0; p < lod.count; p++) {
          for (let v = starts[p]; v < starts[p + 1]; v++) {
            const yl = ly[v]
            const th = thStart + (L.off + lx[v]) * angPerUnit
            const c = Math.cos(th), s = Math.sin(th)

            const z = zb + (zt - zb) * yl
            const r = rb + (rt - rb) * yl
            const yc = ycB + (ycT - ycB) * yl
            const iz = 1 / z

            const X = cx + (fx * (r * c + axB + (axT - axB) * yl)) * iz
            const Y = cy + (fy * (r * s * yc + ayB + (ayT - ayB) * yl)) * iz

            if (v === starts[p]) ctx.moveTo(X, Y)
            else ctx.lineTo(X, Y)
          }

          ctx.closePath()
        }

        drawn = true
      }
    }

    if (drawn) {
      ctx.fillStyle = LUMS[Math.round(lumF * LUM_MAX)]
      ctx.fill()
    }
  }

  ctx.globalAlpha = 1
  ctx.restore()
}

/* ---------- drawing ------------------------------------------------------ */

function render() {
  ctx.globalAlpha = 1
  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, W, H)

  if (finished || appear <= 0) return

  const vanishE = easeInOutCubic(vanish)
  const Z = lerp(0.5, 1, easeOutCubic(appear)) * (1 - vanishE)

  if (Z <= 0.002) return

  // `open` is already a critically damped spring (ease-in-out), so it is used
  // directly. Zoom is interpolated in log space so it feels constant-speed.
  const m = open
  const breathing = 1 + 0.012 * Math.sin(clock * 1.3) * m
  const Qt = Math.exp(Math.log(qMax) * m) * breathing
  const roundM = lerp(1, ROUND_AT_FULL_OPEN, m)

  const unit = S * Z * Qt
  const rx = ZERO_RX * unit
  const ry = ZERO_RY * unit * roundM
  const lw = ZERO_STROKE * unit

  portalRx = rx + lw / 2
  portalRy = ry + lw / 2

  const fade = 1 - smoothstep(0.72, 1, vanish)
  const sweep = open > 0.01 ? 1 : Math.max(0.004, easeInOutCubic(clamp01(appear / 0.85)))

  // The hole turns from white to black as the portal opens
  const white = 1 - smoothstep(0.0, 0.2, open)

  if (white < 0.995) {
    ctx.globalAlpha = fade
    ctx.fillStyle = LUMS[Math.round(white * LUM_MAX)]
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU)
    ctx.fill()
  }

  // The black zero (its stroke sweeps in during the intro)
  ctx.globalAlpha = fade
  ctx.strokeStyle = "black"
  ctx.lineWidth = lw
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.beginPath()
  ctx.ellipse(cx, cy, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + TAU * sweep)
  ctx.stroke()

  // The tunnel: a window into the zero that grows into the whole screen
  const vis = smoothstep(0.05, 0.3, open)

  if (vis > 0.005) {
    const k = smoothstep(0.1, 0.7, open)
    const clipRx = rx - lw / 2 + lw * k
    const clipRy = ry - lw / 2 + lw * k

    drawTunnel(unit, roundM, m, vis, clipRx, clipRy)
  }

  ctx.globalAlpha = 1
}

/* ---------- main loop ---------------------------------------------------- */

function update() {
  const now = performance.now()
  const dt = Math.min((now - last) / 1000, 0.05)
  last = now

  if (canvas.width !== W || canvas.height !== H) resizeCanvas()

  if (!finished) step(dt)
  render()
}

window.addEventListener("resize", resizeCanvas)

resizeCanvas()
run(update)
