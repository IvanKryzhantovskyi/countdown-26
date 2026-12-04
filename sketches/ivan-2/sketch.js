import { createEngine } from "countdown-engine"

const { renderer, input, run, finish, audio } = createEngine()
const { ctx, canvas } = renderer

// sounds
const birthSound = await audio.load("birth.mp3")
const connectionSound = await audio.load("connection.mp3")
const breakingSound = await audio.load("breaking.mp3")

const audioCtx = new (window.AudioContext || window.webkitAudioContext)()

async function loadBuffer(url) {
  const res = await fetch(url)
  return audioCtx.decodeAudioData(await res.arrayBuffer())
}

const expandReverseBuffer = await loadBuffer("expand_reverse.mp3")

const EXPAND_REVERSE_VOLUME = 0.3
//const LOOP_START = 0.5 
//const LOOP_END = 1.5
const FADE = 0.03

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

function playExpandReverse() {
  stopSounds()

  if (audioCtx.state === "suspended") audioCtx.resume()

  const src = audioCtx.createBufferSource()
  const gain = audioCtx.createGain()
  const t = audioCtx.currentTime

  src.buffer = expandReverseBuffer

  //Sound LOOP
  //src.loop = true
  //src.loopStart = Math.min(LOOP_START, expandReverseBuffer.duration)
  //src.loopEnd = Math.min(LOOP_END, expandReverseBuffer.duration)

  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(EXPAND_REVERSE_VOLUME, t + FADE)

  src.connect(gain).connect(audioCtx.destination)
  src.start(0)

  current = { src, gain }
}

let centerX = 0
let centerY = 0
let shapeSize = 0

const totalPoints = 7
let visiblePoints = 1

let isDrawing = false
let connectedPoints = []
let mouseX = 0
let mouseY = 0
let isPullingBack = false
let isRetracting = false

const retractSpeed = 0.12

let wasPressed = false

const curveForwardDuration = 1.4
const curveTension = 0.2
const cornerPoint = 5
const cornerTension = 0.3
let curveProgress = 0
let curveAmount = 0

const pathSamplesPerSegment = 64
let storedPath = null
let pathEnd = 0

// appearance
const dotBirthDuration = 0.45 // from zero to full size
const dotBirthOvershoot = 1.8 // overshoots the size

const bubbleDuration = 0.7 // bubbling 
const bubbleAmplitude = 0.9 // expands

const introDelay = 0.6


const dotProgress = new Array(totalPoints).fill(0)
const bubbleTime = new Array(totalPoints).fill(bubbleDuration)
let introTimer = 0

function degreesToRadians(degrees) {
  return degrees * Math.PI / 180
}

function resizeCanvas() {
  centerX = canvas.width / 2
  centerY = canvas.height / 2
  shapeSize = Math.min(canvas.width, canvas.height) / 8

  if (storedPath) {
    const oldTotal = storedPath.total
    const ratio = oldTotal > 0 ? pathEnd / oldTotal : 1

    storedPath = buildStoredPath(storedPath.amount)
    pathEnd = ratio * storedPath.total
  }
}

function mix(start, end, amount) {
  return start + (end - start) * amount
}

const topAngles = [200, 245, 290, 335, 405]

function getTopCurvePoint(pointNumber) {
  const angle = topAngles[pointNumber]
  const radians = degreesToRadians(angle)

  return {
    x: centerX + shapeSize * Math.cos(radians),
    y: centerY - shapeSize + shapeSize * Math.sin(radians)
  }
}

function getTwoPoint(pointNumber) {
  const bottomLeftX = centerX - shapeSize
  const bottomRightX = centerX + shapeSize
  const bottomY = centerY + shapeSize * 2

  if (pointNumber <= 4) {
    return getTopCurvePoint(pointNumber)
  }

  if (pointNumber === 5) {
    return {
      x: bottomLeftX + shapeSize * 0.2,
      y: bottomY
    }
  }

  return {
    x: bottomRightX,
    y: bottomY
  }
}

function getSnapDistance() {
  return shapeSize * 0.35
}

function getDistanceToPoint(x, y, pointNumber) {
  const point = getTwoPoint(pointNumber)

  const distanceX = x - point.x
  const distanceY = y - point.y

  return Math.sqrt(
    distanceX * distanceX + distanceY * distanceY
  )
}

function findPointNearMouse(x, y) {
  for (let i = 0; i < visiblePoints; i++) {
    if (
      dotProgress[i] > 0.35 &&
      getDistanceToPoint(x, y, i) < getSnapDistance()
    ) {
      return i
    }
  }

  return -1
}

function isAlreadyConnected(pointNumber) {
  return connectedPoints.indexOf(pointNumber) !== -1
}

function hideDotsWhilePullingBack() {
  visiblePoints = Math.max(1, connectedPoints.length - 1)
}

function resetAnimation() {
  stopSounds()
  connectedPoints = []

  isDrawing = false
  isPullingBack = false
  isRetracting = false

  visiblePoints = 0

  for (let i = 0; i < totalPoints; i++) {
    dotProgress[i] = 0
    bubbleTime[i] = bubbleDuration
  }

  wasVisible.fill(false)

  clearStoredPath()
}

function hideStartDot() {
  resetAnimation()
}

function scheduleIntro() {
  introTimer = introDelay
}

function getSeconds(dt) {
  const seconds = dt > 1 ? dt / 1000 : dt

  return Math.min(Math.max(seconds || 0, 0), 0.1)
}

const wasVisible = new Array(totalPoints).fill(false)

function triggerBubble(pointNumber) {
  bubbleTime[pointNumber] = 0
}

function updateDots(dt) {
  const seconds = getSeconds(dt)

  if (introTimer > 0) {
    introTimer -= seconds

    if (introTimer <= 0) {
      introTimer = 0
      visiblePoints = 1
    }
  }

  for (let i = 0; i < totalPoints; i++) {
    const visible = i < visiblePoints

    // точка только что появилась, играем звук рождения
    if (visible && !wasVisible[i]) {
      birthSound.play({ volume: 1, rate: 1 })
    }
    wasVisible[i] = visible

    if (visible) {
      dotProgress[i] = Math.min(1, dotProgress[i] + seconds / dotBirthDuration)
      bubbleTime[i] = Math.min(bubbleDuration, bubbleTime[i] + seconds)
    } else {
      dotProgress[i] = 0
      bubbleTime[i] = bubbleDuration
    }
  }
}

// easeOutBack
function easeBirth(t) {
  const c1 = dotBirthOvershoot
  const c3 = c1 + 1
  const p = t - 1

  return 1 + c3 * p * p * p + c1 * p * p
}

// bubble effect
function getBubble(pointNumber) {
  const t = bubbleTime[pointNumber] / bubbleDuration

  if (t >= 1) {
    return 0
  }

  return Math.exp(-4.5 * t) * Math.sin(t * 16)
}

function getDotRadius(pointNumber) {
  const born = Math.max(0, easeBirth(dotProgress[pointNumber]))
  const bubble = 1 + bubbleAmplitude * getBubble(pointNumber)

  return shapeSize * 0.2 * born * bubble
}

function getTangent(points, i, amount) {
  if (i === cornerPoint && i < points.length - 1) {
    return {
      x: (points[i + 1].x - points[i].x) * cornerTension * amount,
      y: 0
    }
  }

  const k = curveTension * amount
  const a = points[i - 1] || points[i]
  const b = points[i + 1] || points[i]

  return {
    x: (b.x - a.x) * k,
    y: (b.y - a.y) * k
  }
}

function getSegmentControls(points, i, amount) {
  const p1 = points[i - 1]
  const p2 = points[i]
  const t1 = getTangent(points, i - 1, amount)
  const t2 = getTangent(points, i, amount)

  return {
    c1x: p1.x + t1.x,
    c1y: p1.y + t1.y,
    c2x: p2.x - t2.x,
    c2y: p2.y - t2.y
  }
}

function curveSegmentTo(points, i, amount) {
  const c = getSegmentControls(points, i, amount)

  ctx.bezierCurveTo(
    c.c1x, c.c1y, c.c2x, c.c2y,
    points[i].x, points[i].y
  )
}

function buildStoredPath(amount) {
  const points = []

  for (let i = 0; i < totalPoints; i++) {
    points.push(getTwoPoint(i))
  }

  const xs = [points[0].x]
  const ys = [points[0].y]
  const lens = [0]
  const pointLengths = [0]
  let total = 0

  for (let i = 1; i < points.length; i++) {
    const p1 = points[i - 1]
    const p2 = points[i]

    const c = getSegmentControls(points, i, amount)

    for (let s = 1; s <= pathSamplesPerSegment; s++) {
      const t = s / pathSamplesPerSegment
      const u = 1 - t

      const x =
        u * u * u * p1.x +
        3 * u * u * t * c.c1x +
        3 * u * t * t * c.c2x +
        t * t * t * p2.x

      const y =
        u * u * u * p1.y +
        3 * u * u * t * c.c1y +
        3 * u * t * t * c.c2y +
        t * t * t * p2.y

      const dx = x - xs[xs.length - 1]
      const dy = y - ys[ys.length - 1]

      total += Math.sqrt(dx * dx + dy * dy)

      xs.push(x)
      ys.push(y)
      lens.push(total)
    }

    pointLengths.push(total)
  }

  return { xs, ys, lens, pointLengths, total, amount }
}

function createStoredPath() {
  storedPath = buildStoredPath(curveAmount)
  pathEnd = storedPath.total
}

function clearStoredPath() {
  storedPath = null
  pathEnd = 0

  curveProgress = 0
  curveAmount = 0
}

function getPathPointAt(length) {
  const p = storedPath

  if (length <= 0) {
    return { x: p.xs[0], y: p.ys[0] }
  }

  for (let i = 1; i < p.lens.length; i++) {
    if (p.lens[i] >= length) {
      const l0 = p.lens[i - 1]
      const l1 = p.lens[i]
      const t = l1 === l0 ? 0 : (length - l0) / (l1 - l0)

      return {
        x: mix(p.xs[i - 1], p.xs[i], t),
        y: mix(p.ys[i - 1], p.ys[i], t)
      }
    }
  }

  const last = p.lens.length - 1

  return { x: p.xs[last], y: p.ys[last] }
}

function projectOntoStoredPath(x, y, lowLength, highLength) {
  const p = storedPath

  let bestDistance = Infinity
  let bestLength = highLength

  for (let i = 1; i < p.lens.length; i++) {
    const l0 = p.lens[i - 1]
    const l1 = p.lens[i]
    const arc = l1 - l0

    if (arc <= 0 || l1 < lowLength || l0 > highLength) {
      continue
    }

    const ax = p.xs[i - 1]
    const ay = p.ys[i - 1]
    const dx = p.xs[i] - ax
    const dy = p.ys[i] - ay

    const segmentLengthSquared = dx * dx + dy * dy

    let t = segmentLengthSquared === 0
      ? 0
      : ((x - ax) * dx + (y - ay) * dy) / segmentLengthSquared

    const tLow = Math.max(0, (lowLength - l0) / arc)
    const tHigh = Math.min(1, (highLength - l0) / arc)

    t = Math.min(tHigh, Math.max(tLow, t))

    const px = ax + dx * t
    const py = ay + dy * t

    const distX = x - px
    const distY = y - py
    const distance = distX * distX + distY * distY

    if (distance < bestDistance) {
      bestDistance = distance
      bestLength = mix(l0, l1, t)
    }
  }

  return bestLength
}

function getDistanceToPath(path, x, y) {
  let best = Infinity

  for (let i = 1; i < path.xs.length; i++) {
    const ax = path.xs[i - 1]
    const ay = path.ys[i - 1]
    const dx = path.xs[i] - ax
    const dy = path.ys[i] - ay

    const segmentLengthSquared = dx * dx + dy * dy

    let t = segmentLengthSquared === 0
      ? 0
      : ((x - ax) * dx + (y - ay) * dy) / segmentLengthSquared

    t = Math.min(1, Math.max(0, t))

    const distance = Math.hypot(x - (ax + dx * t), y - (ay + dy * t))

    if (distance < best) {
      best = distance
    }
  }

  return best
}

function followMouseAlongStoredPath(x, y) {
  const count = connectedPoints.length

  if (count < 2) {
    return
  }

  const lowLength = storedPath.pointLengths[count - 2]
  const highLength = storedPath.pointLengths[count - 1]

  pathEnd = projectOntoStoredPath(x, y, lowLength, highLength)

  syncMouseToPathEnd()
}

function syncMouseToPathEnd() {
  const end = getPathPointAt(pathEnd)

  mouseX = end.x
  mouseY = end.y
}

function updateConnectedPoints(x, y) {
  const nearPoint = findPointNearMouse(x, y)
  const count = connectedPoints.length

  if (nearPoint === -1 || count === 0) {
    return
  }

  if (isPullingBack) {
    if (nearPoint === connectedPoints[count - 2]) {
      connectedPoints.pop()
      hideDotsWhilePullingBack()
    }

    if (connectedPoints.length === 1) {
      isPullingBack = false

      if (storedPath) {
        clearStoredPath()
      }

      visiblePoints = Math.min(2, totalPoints)
    }

    return
  }

  const nextPoint = connectedPoints[count - 1] + 1

  if (
    nearPoint === nextPoint &&
    !isAlreadyConnected(nearPoint)
  ) {
    connectedPoints.push(nearPoint)

    // connection sound
    connectionSound.play({
      volume: 1,
      rate: 1
    })

    // breaking sound
    if (connectedPoints.length === totalPoints) {
      setTimeout(() => {
        breakingSound.play({ volume: 1, rate: 1 })
      }, 140) // delay
    }

    triggerBubble(nearPoint)

    visiblePoints = Math.min(
      nearPoint + 2,
      totalPoints
    )
  }

  if (connectedPoints.length === totalPoints) {
    isDrawing = false
  }
}

function startDrawing(x, y) {
  isDrawing = true
  isRetracting = false

  mouseX = x
  mouseY = y
}

function moveEndTowards(point) {
  const step = shapeSize * retractSpeed

  const distanceX = point.x - mouseX
  const distanceY = point.y - mouseY

  const distance = Math.sqrt(
    distanceX * distanceX + distanceY * distanceY
  )

  if (distance <= step) {
    mouseX = point.x
    mouseY = point.y
    return true
  }

  mouseX += distanceX / distance * step
  mouseY += distanceY / distance * step

  return false
}

function retractAlongStoredPath() {
  const step = shapeSize * retractSpeed
  const count = connectedPoints.length

  if (count < 2) {
    finishStoredRetraction()
    return
  }

  const lowLength = storedPath.pointLengths[count - 2]

  pathEnd = Math.max(lowLength, pathEnd - step)

  if (pathEnd <= lowLength) {
    connectedPoints.pop()

    hideDotsWhilePullingBack()
  }

  if (connectedPoints.length === 1) {
    finishStoredRetraction()
    return
  }

  syncMouseToPathEnd()
}

function finishStoredRetraction() {
  hideStartDot()

  // NEXT
  finish()
}

function updateRetracting() {
  if (!isRetracting) {
    return
  }

  if (storedPath && isPullingBack) {
    retractAlongStoredPath()
    return
  }

  const count = connectedPoints.length

  if (count === 0) {
    isRetracting = false
    return
  }

  let targetDot = connectedPoints[count - 1]

  if (isPullingBack) {
    targetDot = connectedPoints[count - 2]
  }

  const hasArrived = moveEndTowards(
    getTwoPoint(targetDot)
  )

  if (!hasArrived) {
    return
  }

  if (isPullingBack) {
    connectedPoints.pop()
  } else {
    isPullingBack = true
  }

  hideDotsWhilePullingBack()

  if (connectedPoints.length === 1 && isPullingBack) {
    hideStartDot()

    scheduleIntro()
  }
}

function easeOutBack(t) {
  const c1 = 0.6
  const c3 = c1 + 1
  const p = t - 1

  return 1 + c3 * p * p * p + c1 * p * p
}

function isShapeComplete() {
  return connectedPoints.length === totalPoints && !isPullingBack
}

function updateCurveAmount(dt) {
  if (storedPath) {
    return
  }

  let seconds = dt > 1 ? dt / 1000 : dt
  seconds = Math.min(Math.max(seconds || 0, 0), 0.1)

  if (isShapeComplete()) {
    curveProgress = Math.min(
      1,
      curveProgress + seconds / curveForwardDuration
    )
  } else {
    curveProgress = 0
  }

  curveAmount = easeOutBack(curveProgress)
}

function drawBackground() {
  ctx.fillStyle = "white"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
}

function drawPoints() {
  ctx.fillStyle = "black"

  for (let i = 0; i < visiblePoints; i++) {
    const radius = getDotRadius(i)

    if (radius <= 0) {
      continue
    }

    const point = getTwoPoint(i)

    ctx.beginPath()

    ctx.arc(
      point.x,
      point.y,
      radius,
      0,
      Math.PI * 2
    )

    ctx.fill()
  }
}

function drawStoredLine() {
  const p = storedPath

  ctx.beginPath()
  ctx.moveTo(p.xs[0], p.ys[0])

  for (let i = 1; i < p.lens.length; i++) {
    if (p.lens[i] <= pathEnd) {
      ctx.lineTo(p.xs[i], p.ys[i])
      continue
    }

    const l0 = p.lens[i - 1]
    const l1 = p.lens[i]
    const t = l1 === l0 ? 0 : (pathEnd - l0) / (l1 - l0)

    ctx.lineTo(
      mix(p.xs[i - 1], p.xs[i], t),
      mix(p.ys[i - 1], p.ys[i], t)
    )

    break
  }

  ctx.stroke()
}

function drawLine() {
  if (connectedPoints.length === 0) {
    return
  }

  ctx.strokeStyle = "black"
  ctx.lineWidth = shapeSize * 0.4
  ctx.lineCap = "round"
  ctx.lineJoin = "round"

  if (storedPath) {
    drawStoredLine()
    return
  }

  let dotsToDraw = connectedPoints.length

  if (isPullingBack) {
    dotsToDraw--
  }

  const points = []

  for (let i = 0; i < dotsToDraw; i++) {
    points.push(getTwoPoint(connectedPoints[i]))
  }

  ctx.beginPath()

  for (let i = 0; i < points.length; i++) {
    if (i === 0) {
      ctx.moveTo(points[i].x, points[i].y)
      continue
    }

    if (curveAmount > 0.0001) {
      curveSegmentTo(points, i, curveAmount)
    } else {
      ctx.lineTo(points[i].x, points[i].y)
    }
  }

  if (
    isDrawing ||
    isPullingBack ||
    connectedPoints.length < totalPoints
  ) {
    ctx.lineTo(mouseX, mouseY)
  }

  ctx.stroke()
}

function collapseIfTouchingShape(x, y) {
  const path = buildStoredPath(curveAmount)

  if (getDistanceToPath(path, x, y) >= getSnapDistance()) {
    return
  }

  storedPath = path
  pathEnd = path.total

  isPullingBack = true
  isDrawing = false
  isRetracting = true

  hideDotsWhilePullingBack()
  syncMouseToPathEnd()

  playExpandReverse()
}

function pressMouse(x, y) {
  const count = connectedPoints.length

  if (count === totalPoints) {
    const lastPoint = connectedPoints[count - 1]

    if (
      getDistanceToPoint(x, y, lastPoint) <
      getSnapDistance()
    ) {
      isPullingBack = true
      startDrawing(x, y)
      createStoredPath()
      hideDotsWhilePullingBack()

      playExpandReverse()
    } else if (!isPullingBack && !isRetracting) {
      collapseIfTouchingShape(x, y)
    }

    return
  }

  // drawing begins only upon clicking the first point
  const startPoint = findPointNearMouse(x, y)

  if (startPoint === 0) {
    if (storedPath) {
      clearStoredPath()
    }

    connectedPoints = [startPoint]
    visiblePoints = Math.min(2, totalPoints)
    isPullingBack = false

    // click on the first point and a second point is born
    triggerBubble(0)

    startDrawing(x, y)
  }
}

function moveMouse(x, y) {
  if (isDrawing) {
    mouseX = x
    mouseY = y

    updateConnectedPoints(x, y)

    if (storedPath && isPullingBack) {
      followMouseAlongStoredPath(x, y)
    }
  }
}

function releaseMouse() {
  if (isDrawing) {
    isRetracting = true

    if (!isPullingBack) {
      visiblePoints = Math.max(1, connectedPoints.length)
    }
  }

  isDrawing = false
}

function handleInput() {
  const isPressed = input.isPressed()

  if (isPressed && !wasPressed) {
    pressMouse(input.getX(), input.getY())
  } else if (isPressed) {
    moveMouse(input.getX(), input.getY())
  }

  if (!isPressed && wasPressed) {
    releaseMouse()
  }

  wasPressed = isPressed
}

function update(dt) {
  handleInput()
  updateRetracting()
  updateCurveAmount(dt)
  updateDots(dt)

  drawBackground()
  drawLine()
  drawPoints()
}

window.addEventListener("resize", resizeCanvas)

resizeCanvas()
run(update)