import { createEngine } from "countdown-engine"

const { renderer, run, finish, audio } = createEngine()
const { ctx, canvas } = renderer

const birthSound = await audio.load("birth.mp3")
const exitingSound = await audio.load("exiting.mp3")

const EXIT_SOUND_AT = 0.2 // exit progress (0..1) at which the exiting sound plays


/* ---------- sound: expand via Web Audio API (loop + soft stop) ----------- */

const audioCtx = new (window.AudioContext || window.webkitAudioContext)()

async function loadBuffer(url) {
  const res = await fetch(url)
  return audioCtx.decodeAudioData(await res.arrayBuffer())
}

const expandBuffer = await loadBuffer("expand.mp3")

const tunnelBuffer = await loadBuffer("tunnel.mp3")

const TUNNEL_VOLUME = 0.6 // maximum tunnel volume
const TUNNEL_SMOOTH = 0.08 // volume smoothing time (sec)

let tunnelSrc = null
let tunnelGain = null

function startTunnel() {
  if (tunnelSrc) return

  if (audioCtx.state === "suspended") audioCtx.resume()

  tunnelSrc = audioCtx.createBufferSource()
  tunnelGain = audioCtx.createGain()

  tunnelSrc.buffer = tunnelBuffer
  tunnelSrc.loop = true // if the file is shorter than the flight, it loops
  tunnelGain.gain.value = 0

  tunnelSrc.connect(tunnelGain).connect(audioCtx.destination)
  tunnelSrc.start(0)
}

function setTunnelVolume(v) {
  if (!tunnelGain) return
  tunnelGain.gain.setTargetAtTime(v, audioCtx.currentTime, TUNNEL_SMOOTH)
}

function stopTunnel() {
  if (!tunnelSrc) return

  const src = tunnelSrc
  const t = audioCtx.currentTime

  tunnelGain.gain.cancelScheduledValues(t)
  tunnelGain.gain.setTargetAtTime(0, t, 0.03)
  src.stop(t + 0.2)

  tunnelSrc = null
  tunnelGain = null
}

// which part of the file to loop (in seconds), set your own values
const LOOP_START = 0.5
const LOOP_END = 1.5
const FADE = 0.03 // short fade to avoid a click when stopping
const EXPAND_VOLUME = 0.3 // expand volume (0 = silent, 1 = as in the file)
const EXPAND_DELAY = 0.25 // delay after birth before expand starts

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

function playExpand(volume = 1) {
  stopSounds()

  if (audioCtx.state === "suspended") audioCtx.resume()

  const src = audioCtx.createBufferSource()
  const gain = audioCtx.createGain()
  const t = audioCtx.currentTime

  // LOOP test
  src.buffer = expandBuffer
  //src.loop = true
  //src.loopStart = Math.min(LOOP_START, expandBuffer.duration)
  //src.loopEnd = Math.min(LOOP_END, expandBuffer.duration)

  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(volume, t + FADE)

  src.connect(gain).connect(audioCtx.destination)
  src.start(0)

  current = { src, gain }
}

/* ==========================================================================
   ZERO / WAVY TUNNEL

   Lifecycle
     1. A black zero sweeps itself in on white.
     2. Click on the zero -> we fly INTO it. Black wavy lines grow out
        of the zero and become an endless tunnel. The mouse steers the ship
        (left / right AND up / down). No need to hold the button.
     3. Click again (anywhere) -> we keep flying FORWARD: a white opening
        appears at the far end, grows smoothly towards us and we fly out
        of the zero.
     4. Empty white page -> finish() (once).

   Model
     - The tunnel is a STATIC object in world coordinates. Its shape depends
       only on the world depth w:  axis path(w), radius(w), ring rotation(w),
       stripe width(w). Nothing in it depends on time or on the camera.
     - Every ring of the tunnel carries ONE rotation and ONE stripe width
       shared by all stripes -> stripes are always equally spaced and can
       never overlap or slide against each other.
     - The rings are sampled on a grid fixed to the WORLD (not to the camera),
       so the vertices of the stripes ride rigidly with the wall.
     - Flight = the camera moves along w:  w = z + travel  (z = view depth).
     - Depth fog is a pure view effect (atmosphere), not geometry.
   ========================================================================== */

/* ---------- constants ---------------------------------------------------- */

const TAU = Math.PI * 2

// Base zero in units of S (S = min(w, h) / 8)
const ZERO_RX = 1.05
const ZERO_RY = 1.75
const ZERO_STROKE = 0.5
const ROUND_AT_FULL_OPEN = 0.63

// Timing (seconds)
const INTRO_DELAY = 0.3
const INTRO_TIME = 1.6
const OPEN_OMEGA = 2.2

// Tunnel
const STRIPES = 32 // black stripes around the tube
const Z_FAR = 36 // the tube ends here
const FILL_NEAR = 0.5 // share of each stripe pitch covered by black

// Ring sampling on the world grid
const RING_STEP = 0.045 // ring spacing relative to depth (smaller = smoother)
const DW_MIN = 0.002 // finest world spacing of rings (near the camera)
const DW_MAX = 0.512 // coarsest world spacing of rings (far away)
const MAX_RINGS = 600

// Depth fog (view effect only: white walls fade to black far away)
const FOG_START = 1.0
const FOG_END = 26
const FOG_MAX = 0.97 // 1 = walls turn fully black at FOG_END
const FOG_POW = 0.8 // < 1: darkens faster at first

// Static shape of the tunnel (functions of world depth w)
const RADIUS_AMP = 0.05
const RADIUS_FREQ = 0.9
const TWIST_RATE = 0.05 // rad per unit of depth: the spiral of the stripes
const TWIST_AMP = 0.6 // slow swing of the whole twist along the tunnel
const TWIST_FREQ = 0.19
const WAVE_AMP = 0.42 // waviness of the stripes (rad); all stripes move together
const WAVE_FREQ = 0.9
const WAVE2_AMP = 0.5 // second, slower harmonic (share of WAVE_AMP)
const WAVE2_FREQ = 0.31
const PULSE_AMP = 0.18 // stripes swell and thin out along the tunnel
const PULSE_FREQ = 1.1

// Flight
const FLY_SPEED = 3.2 // depth units per second
const BEND_X = [{ a: 0.22, k: 0.13, p: 0.0 }, { a: 0.10, k: 0.29, p: 1.7 }]
const BEND_Y = [{ a: 0.14, k: 0.11, p: 2.1 }, { a: 0.07, k: 0.23, p: 0.6 }]

// Steering with the mouse, horizontal
const STEER_RANGE = 0.35
const STEER_YAW = 0.3
const STEER_SHIFT = 0.18
const STEER_ROLL = 0.12
const YAW_Z = 0.8

// Steering with the mouse, vertical (mouse up = steer up)
const STEER_RANGE_Y = 0.35
const STEER_PITCH = 0.25
const STEER_SHIFT_Y = 0.18

// Exit: the opening grows smoothly (constant zoom rate, eased in and out)
const EXIT_DURATION = 2.0 // seconds from the exit click to a fully white screen
const EXIT_Z_MIN = 0.04 // depth of the opening at the end of the move
const EXIT_MIN_START = 3 // never start closer than this
const EXIT_SLOW = 0.7 // camera slows down by this share during the exit

// Protection from an accidental double click: the exit click is ignored
// during this time after entering the tunnel (seconds). Set 0 to disable.
const MIN_FLIGHT_TIME = 0.4

/* ---------- helpers ------------------------------------------------------ */

const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x)
const clampSigned = x => (x < -1 ? -1 : x > 1 ? 1 : x)
const lerp = (a, b, t) => a + (b - a) * t

function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

const easeOutCubic = t => 1 - Math.pow(1 - t, 3)
const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/* ---------- state -------------------------------------------------------- */

let W = 0, H = 0, cx = 0, cy = 0, S = 0
let qMax = 8

let held = false // true while we are flying inside the tunnel (toggled by click)
let started = false
let exiting = false
let finished = false
let coverDone = false // the opening covers the whole screen

let introClock = 0
let appear = 0
let open = 0
let openVel = 0
let energy = 0

// sound flags
let birthPlayed = false
let expandStarted = false
let expandStopped = false
let exitingPlayed = false

let travel = 0 // camera position along the tunnel (world depth)
let flightTime = 0 // seconds since entering the tunnel
let exitTime = 0
let exitK = 0 // 0 -> 1 eased progress of the exit
let zExitStart = Z_FAR
let zEnd = Z_FAR
let lastZLimit = Z_FAR // length of the tunnel drawn in the last frame

let pointerX = 0
let pointerY = 0
let steer = 0 // + = right
let steerY = 0 // + = up

let portalRx = 0, portalRy = 0
let last = performance.now()

// scratch buffers for one frame of the tunnel
const N1 = MAX_RINGS + 1
const ANGULAR_VERTICES = STRIPES * 2
const zs = new Float64Array(N1)
const axs = new Float32Array(N1)
const ays = new Float32Array(N1)
const radii = new Float32Array(N1)
const rotations = new Float32Array(N1)
const halfWidths = new Float32Array(N1)
const shade = new Uint8Array(N1)
const surfaceXs = new Float32Array(ANGULAR_VERTICES * N1)
const surfaceYs = new Float32Array(ANGULAR_VERTICES * N1)

// reusable result objects
const tmpSurface = { ax: 0, ay: 0, radius: 1, rotation: 0, halfWidth: 0.1, shade: 255 }
const tmpPoint = { x: 0, y: 0 }

/* ---------- sizing ------------------------------------------------------- */

function resizeCanvas() {
  const firstTime = W === 0

  W = canvas.width
  H = canvas.height
  cx = W / 2
  cy = H / 2
  S = Math.min(W, H) / 8

  const irx = (ZERO_RX - ZERO_STROKE / 2) * S
  const iry = (ZERO_RY * ROUND_AT_FULL_OPEN - ZERO_STROKE / 2) * S
  qMax = Math.hypot(W / 2 / irx, H / 2 / iry) * 1.4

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

// Start the exit: we do not go back, we fly out of the zero.
// The opening starts at the end of the tunnel that is currently drawn.
function startExit() {
  if (!started || exiting) return

  held = false
  exiting = true
  exitTime = 0
  exitK = 0
  zExitStart = Math.min(Z_FAR, Math.max(EXIT_MIN_START, lastZLimit))
  zEnd = zExitStart
}

canvas.addEventListener("pointerdown", e => {
  updatePointer(e)

  if (exiting || finished) return

  // 1st click: on the zero -> fly into the tunnel
  if (!started) {
    if (appear < 0.85) return
    if (!isOverPortal(pointerX, pointerY)) return

    held = true
    started = true
    flightTime = 0
    startTunnel()
    return
  }

  // 2nd click (anywhere) -> fly out of the tunnel
  if (flightTime < MIN_FLIGHT_TIME) return
  startExit()
})

canvas.addEventListener("pointermove", updatePointer)

/* ---------- simulation --------------------------------------------------- */

function step(dt) {
  introClock += dt

  if (started) flightTime += dt

  // birth: the zero starts to appear
  if (!birthPlayed && introClock >= INTRO_DELAY) {
    const activated = navigator.userActivation
      ? navigator.userActivation.hasBeenActive
      : true

    birthPlayed = true

    if (activated) birthSound.play({ volume: 1, rate: 1 })
  }

  // expand: while the zero is being drawn
  if (!expandStarted && introClock >= INTRO_DELAY + EXPAND_DELAY) {
    expandStarted = true
    playExpand(EXPAND_VOLUME)
  }

  // the zero is fully drawn (the stroke reaches its end at appear = 0.85)
  if (expandStarted && !expandStopped && appear >= 0.85) {
    expandStopped = true
    stopSounds()
  }

  if (introClock >= INTRO_DELAY) {
    appear = Math.min(1, appear + (dt * (held ? 3.5 : 1)) / INTRO_TIME)
  }

  const flying = held || exiting
  const target = flying ? 1 : 0
  const w = OPEN_OMEGA
  openVel += (w * w * (target - open) - 2 * w * openVel) * dt
  open += openVel * dt

  if (open < 0) { open = 0; openVel = 0 }
  else if (open > 1) { open = 1; openVel = 0 }

  energy += (target - energy) * (1 - Math.exp(-dt * 1.4))

  setTunnelVolume(TUNNEL_VOLUME * energy * (1 - exitK))

  if (exiting) {
    exitTime += dt
    exitK = smoothstep(0, EXIT_DURATION, exitTime)
  }

  if (exiting && !exitingPlayed && (exitK >= EXIT_SOUND_AT || coverDone)) {
    exitingPlayed = true
    exitingSound.play({ volume: 1, rate: 1 })
  }

  // The camera flies along the static tunnel. During the exit it eases down,
  // so the wall near the opening does not keep whirling past the camera.
  travel += FLY_SPEED * energy * (1 - EXIT_SLOW * exitK) * dt

  // The opening moves in log-depth space: constant zoom rate, soft start and
  // soft end. It never touches the shape of the tunnel.
  if (exiting) {
    zEnd = zExitStart * Math.pow(EXIT_Z_MIN / zExitStart, exitK)
  }

  // Steering: horizontal and vertical use the same smoothing
  const steerTarget = clampSigned((pointerX - cx) / (W * STEER_RANGE))
  const steerYTarget = clampSigned((cy - pointerY) / (H * STEER_RANGE_Y))
  const k = 1 - Math.exp(-dt * 3.2)
  steer += (steerTarget - steer) * k
  steerY += (steerYTarget - steerY) * k

  // Out of the zero: the opening has covered the whole screen
  if (exiting && (coverDone || exitK >= 1) && !finished) {
    finished = true
    stopSounds()
    stopTunnel()
    finish()
  }
}

/* ---------- tunnel geometry ---------------------------------------------- */

// Centre line of the tunnel as seen from the camera that sits at depth
// `travel`: world path minus its position and heading at the camera.
function pathOffset(z, comps, scale) {
  let off = 0
  let h0 = 0

  for (const c of comps) {
    const a = c.a * scale
    const ph = c.k * travel + c.p

    off -= (a / c.k) * (Math.cos(c.k * z + ph) - Math.cos(ph))
    h0 += a * Math.sin(ph)
  }

  return off - h0 * z
}

// Smooth steering offset: zero slope at the camera, straight line far away.
function slopeOffset(z, slope) {
  return slope * (z - YAW_Z * (1 - Math.exp(-z / YAW_Z)))
}

/*
  Static ring of the tunnel at view depth z (world depth w = z + travel).
  Rotation and stripe width are shared by ALL stripes of the ring:
  equal spacing is guaranteed, stripes cannot cross or slide.
*/
function sampleSurface(z, v, out) {
  const w = z + travel

  out.ax = pathOffset(z, BEND_X, v.hsx) + slopeOffset(z, v.yawSlope)
  out.ay = pathOffset(z, BEND_Y, v.hsy) + slopeOffset(z, v.pitchSlope)
  out.radius = 1 + RADIUS_AMP * Math.sin(RADIUS_FREQ * w)

  // Spiral + slow twist + waviness: one rotation for the whole ring
  out.rotation =
    TWIST_RATE * w +
    TWIST_AMP * Math.sin(TWIST_FREQ * w + 1.0) +
    WAVE_AMP * Math.sin(WAVE_FREQ * w) +
    WAVE_AMP * WAVE2_AMP * Math.sin(WAVE2_FREQ * w + 2.1)

  const fill = Math.min(0.8, Math.max(0.12, FILL_NEAR * (1 + PULSE_AMP * Math.sin(PULSE_FREQ * w))))
  out.halfWidth = (fill * Math.PI) / STRIPES

  // Depth fog: view effect only
  const fog = Math.pow(smoothstep(FOG_START, FOG_END, z), FOG_POW)
  out.shade = Math.round(255 * (1 - FOG_MAX * fog))

  return out
}

// Screen position of the tube axis for a sampled surface at depth z
function projectAxis(z, s, v, out) {
  out.x = cx + (v.fx * (s.ax - v.camX)) / z
  out.y = cy + (v.fy * (s.ay - v.camY)) / z
  return out
}

/*
  Ring depths. Inner rings lie on a grid fixed to the WORLD (multiples of a
  power-of-two spacing that grows with depth), so the vertices of the walls
  move rigidly with the tunnel. Only the two end rings (screen clip and the
  far end) sit at the view limits.
*/
function buildRings(zStart, zLimit) {
  let n = 0
  let z = zStart
  zs[n++] = z

  while (n < MAX_RINGS - 1) {
    let dw = Math.min(DW_MAX, Math.max(DW_MIN, z * RING_STEP))
    dw = DW_MIN * Math.pow(2, Math.floor(Math.log2(dw / DW_MIN)))

    let zn = (Math.floor((z + travel) / dw) + 1) * dw - travel
    if (zn - z < dw * 0.3) zn += dw // avoid tiny sliver segments (stays on the grid)

    if (zn >= zLimit) break
    zs[n++] = zn
    z = zn
  }

  zs[n++] = zLimit
  return n
}

function addSurfaceQuad(j, angleA, angleB) {
  const row = j * ANGULAR_VERTICES
  const nextRow = row + ANGULAR_VERTICES

  ctx.moveTo(surfaceXs[row + angleA], surfaceYs[row + angleA])
  ctx.lineTo(surfaceXs[nextRow + angleA], surfaceYs[nextRow + angleA])
  ctx.lineTo(surfaceXs[nextRow + angleB], surfaceYs[nextRow + angleB])
  ctx.lineTo(surfaceXs[row + angleB], surfaceYs[row + angleB])
  ctx.closePath()
}

function drawTunnel(v, zStart, zLimit, drawCaps, closeEnd) {
  const fx = v.fx
  const fy = v.fy

  // 1. Rings on the world grid + their static data
  const R = buildRings(zStart, zLimit)
  const lastRing = R - 1

  for (let j = 0; j < R; j++) {
    const s = sampleSurface(zs[j], v, tmpSurface)

    axs[j] = s.ax
    ays[j] = s.ay
    radii[j] = s.radius
    rotations[j] = s.rotation
    halfWidths[j] = s.halfWidth
    shade[j] = s.shade
  }

  // 2. Shared surface vertices on a depth-angle grid.
  //    Stripe edges AND wall gaps use the very same vertices.
  for (let j = 0; j < R; j++) {
    const invZ = 1 / zs[j]
    const row = j * ANGULAR_VERTICES
    const rad = radii[j]
    const offX = axs[j] - v.camX
    const offY = ays[j] - v.camY
    const rot = rotations[j]
    const hw = halfWidths[j]

    for (let i = 0; i < STRIPES; i++) {
      const centre = (i * TAU) / STRIPES + rot
      const aL = centre - hw
      const aR = centre + hw
      const left = row + i * 2

      surfaceXs[left] = cx + fx * (rad * Math.cos(aL) + offX) * invZ
      surfaceYs[left] = cy + fy * (rad * Math.sin(aL) + offY) * invZ
      surfaceXs[left + 1] = cx + fx * (rad * Math.cos(aR) + offX) * invZ
      surfaceYs[left + 1] = cy + fy * (rad * Math.sin(aR) + offY) * invZ
    }
  }

  // 3. The farthest things first
  ctx.fillStyle = "black"

  if (closeEnd) {
    // Closed black end of the tunnel
    const ex = cx + (fx * (axs[lastRing] - v.camX)) / zs[lastRing]
    const ey = cy + (fy * (ays[lastRing] - v.camY)) / zs[lastRing]
    ctx.beginPath()
    ctx.ellipse(
      ex, ey,
      (fx * radii[lastRing] * 1.06) / zs[lastRing],
      (fy * radii[lastRing] * 1.06) / zs[lastRing],
      0, 0, TAU
    )
    ctx.fill()
  }

  if (drawCaps) {
    // Rounded tips of the growing lines
    ctx.beginPath()

    for (let i = 0; i < STRIPES; i++) {
      const left = lastRing * ANGULAR_VERTICES + i * 2
      const right = left + 1
      const capX = (surfaceXs[left] + surfaceXs[right]) / 2
      const capY = (surfaceYs[left] + surfaceYs[right]) / 2
      const capR = Math.hypot(
        surfaceXs[left] - surfaceXs[right],
        surfaceYs[left] - surfaceYs[right]
      ) / 2

      if (capR < 0.3) continue

      ctx.moveTo(capX + capR, capY)
      ctx.arc(capX, capY, capR, 0, TAU)
    }

    ctx.fill()
  }

  // 4. Solid walls, painted far -> near. Each depth segment: white gaps,
  //    then black stripes. Same-colour strokes hide seams between quads.
  ctx.lineWidth = 1
  ctx.lineJoin = "round"

  for (let j = R - 2; j >= 0; j--) {
    const sh = shade[j]
    const col = "rgb(" + sh + "," + sh + "," + sh + ")"

    // white (fogged) gaps between stripe i and stripe i+1
    ctx.beginPath()

    for (let i = 0; i < STRIPES; i++) {
      const i1 = i + 1 === STRIPES ? 0 : i + 1
      addSurfaceQuad(j, i * 2 + 1, i1 * 2)
    }

    ctx.fillStyle = col
    ctx.strokeStyle = col
    ctx.fill()
    ctx.stroke()

    // black stripes
    ctx.beginPath()

    for (let i = 0; i < STRIPES; i++) {
      addSurfaceQuad(j, i * 2, i * 2 + 1)
    }

    ctx.fillStyle = "black"
    ctx.strokeStyle = "black"
    ctx.fill()
    ctx.stroke()
  }
}

function addEllipse(x, y, rx, ry) {
  ctx.moveTo(x + rx, y)
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU)
}

/* ---------- drawing ------------------------------------------------------ */

function render() {
  ctx.globalAlpha = 1
  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, W, H)

  if (finished || appear <= 0) return

  const m = open
  const roundM = lerp(1, ROUND_AT_FULL_OPEN, m)
  const Z = lerp(0.5, 1, easeOutCubic(appear))
  const Qt = Math.exp(Math.log(qMax) * m)
  const zIn = 1 / Qt
  const unit = S * Z * Qt

  const fx = (ZERO_RX - ZERO_STROKE / 2) * S * Z
  const fy = (ZERO_RY * roundM - ZERO_STROKE / 2) * S * Z

  const rx = ZERO_RX * unit
  const ry = ZERO_RY * unit * roundM
  const lw = ZERO_STROKE * unit

  portalRx = rx + lw / 2
  portalRy = ry + lw / 2

  const gate = smoothstep(0.05, 0.6, m)
  const blend = smoothstep(0.4, 1, m)
  const steerEff = steer * blend
  const steerYEff = steerY * blend

  // Camera shift (the ship moves; the world moves the opposite way)
  const camX = steerEff * STEER_SHIFT
  const camY = -steerYEff * STEER_SHIFT_Y // mouse up -> camera up -> world down

  // Heading change: the far end of the tunnel swings away from the heading
  const yawSlope = (-steerEff * STEER_YAW * W) / fx
  const pitchSlope = (steerYEff * STEER_PITCH * H) / fy

  // One view description shared by everything that is drawn
  const v = {
    fx, fy, gate, camX, camY, yawSlope, pitchSlope,
    hsx: ((W * 0.5) / fx) * gate,
    hsy: ((H * 0.5) / fy) * gate
  }

  // Banking fades out smoothly during the exit -> stable finish
  const rollFade = exiting ? 1 - smoothstep(0, EXIT_DURATION * 0.6, exitTime) : 1
  const roll = -steerEff * STEER_ROLL * rollFade

  // Exit: once the opening covers the whole screen, only white is left.
  let opening = null

  if (exiting) {
    const sEnd = sampleSurface(zEnd, v, tmpSurface)
    const e = projectAxis(zEnd, sEnd, v, tmpPoint)
    const ex = e.x
    const ey = e.y
    const erx = (fx * sEnd.radius) / zEnd
    const ery = (fy * sEnd.radius) / zEnd
    const k = 1.2 // margin for the banking rotation
    let all = true

    for (let c = 0; c < 4; c++) {
      const px = cx + ((c & 1 ? W : 0) - cx) * k
      const py = cy + ((c & 2 ? H : 0) - cy) * k
      const dx = (px - ex) / erx
      const dy = (py - ey) / ery

      if (dx * dx + dy * dy >= 1) { all = false; break }
    }

    if (all) coverDone = true
    opening = { x: ex, y: ey, rx: erx, ry: ery }
  }

  if (coverDone) return

  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(roll)
  ctx.translate(-cx, -cy)

  // Draw the exit rim before the tunnel so nearer wall quads occlude it.
  if (opening && zEnd < Z_FAR && zEnd > 0.005) {
    const zA = zEnd * 0.88
    const sA = sampleSurface(zA, v, tmpSurface)
    const a = projectAxis(zA, sA, v, tmpPoint)

    ctx.fillStyle = "black"
    ctx.beginPath()
    addEllipse(opening.x, opening.y, opening.rx, opening.ry)
    addEllipse(a.x, a.y, (fx * sA.radius) / zA, (fy * sA.radius) / zA)
    ctx.fill("evenodd")
  }

  // The tunnel: only the part that can be on screen
  const reveal = easeOutCubic(smoothstep(0.03, 0.8, m))
  const zReveal = zIn + (Z_FAR - zIn) * reveal
  const zLimit = exiting ? Math.min(zReveal, zEnd) : zReveal
  lastZLimit = zLimit

  const diag = Math.hypot(W / 2, H / 2)
  const zVisible = (0.6 * Math.min(fx, fy)) / diag
  // Keep the near wall visible as the exit plane moves inside the normal clip.
  const zStart = exiting
    ? Math.min(Math.max(zIn, zVisible), zLimit * 0.5)
    : Math.max(zIn, zVisible)

  if (m > 0.01 && zLimit > zStart * 1.01) {
    const drawCaps = !exiting && zReveal < Z_FAR * 0.995
    const closeEnd = !exiting && zReveal >= Z_FAR * 0.995

    drawTunnel(v, zStart, zLimit, drawCaps, closeEnd)
  }

  // The black zero itself (its stroke sweeps in during the intro)
  if (m < 0.985) {
    const sweep = m > 0.01 ? 1 : Math.max(0.004, easeInOutCubic(clamp01(appear / 0.85)))
    const sRing = sampleSurface(zIn, v, tmpSurface)
    const ring = projectAxis(zIn, sRing, v, tmpPoint)

    ctx.strokeStyle = "black"
    ctx.lineWidth = lw
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
    ctx.beginPath()
    ctx.ellipse(ring.x, ring.y, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + TAU * sweep)
    ctx.stroke()
  }

  ctx.restore()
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