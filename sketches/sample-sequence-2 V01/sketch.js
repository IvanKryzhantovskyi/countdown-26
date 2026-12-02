import { createEngine } from "countdown-engine"

const { renderer, input, run } = createEngine()
const { ctx, canvas } = renderer

let centerX = 0
let centerY = 0
let shapeSize = 0

const totalPoints = 9

let isDrawing = false
let connectedPoints = []
let mouseX = 0
let mouseY = 0
let isPullingBack = false
let isRetracting = false
const retractSpeed = 0.12

let wasPressed = false

function degreesToRadians(degrees) {
  return degrees * Math.PI / 180
}

function resizeCanvas() {
  centerX = canvas.width / 2
  centerY = canvas.height / 2
  shapeSize = Math.min(canvas.width, canvas.height) / 8
}

function mix(start, end, amount) {
  return start + (end - start) * amount
}

function getTopCurvePoint(pointNumber) {
  const angle = 200 + pointNumber * 45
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

  if (pointNumber <= 5) {
    return getTopCurvePoint(pointNumber)
  }

  if (pointNumber === 6) {
    const endOfCurve = getTopCurvePoint(5)
    return {
      x: mix(endOfCurve.x, bottomLeftX, 0.5),
      y: mix(endOfCurve.y, bottomY, 0.5)
    }
  }

  if (pointNumber === 7) {
    return { x: bottomLeftX, y: bottomY }
  }

  return { x: bottomRightX, y: bottomY }
}

function getSnapDistance() {
  return shapeSize * 0.35
}

function getDistanceToPoint(x, y, pointNumber) {
  const point = getTwoPoint(pointNumber)
  const distanceX = x - point.x
  const distanceY = y - point.y
  return Math.sqrt(distanceX * distanceX + distanceY * distanceY)
}

function findPointNearMouse(x, y) {
  for (let i = 0; i < totalPoints; i++) {
    if (getDistanceToPoint(x, y, i) < getSnapDistance()) {
      return i
    }
  }
  return -1
}

function isAlreadyConnected(pointNumber) {
  return connectedPoints.indexOf(pointNumber) !== -1
}

function updateConnectedPoints(x, y) {
  const nearPoint = findPointNearMouse(x, y)
  const count = connectedPoints.length

  if (nearPoint === -1) {
    return
  }

  if (isPullingBack) {
    if (nearPoint === connectedPoints[count - 2]) {
      connectedPoints.pop()
    }
    if (connectedPoints.length === 1) {
      isPullingBack = false
    }
    return
  }

  if (!isAlreadyConnected(nearPoint)) {
    connectedPoints.push(nearPoint)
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
  const distance = Math.sqrt(distanceX * distanceX + distanceY * distanceY)

  if (distance <= step) {
    mouseX = point.x
    mouseY = point.y
    return true
  }

  mouseX = mouseX + distanceX / distance * step
  mouseY = mouseY + distanceY / distance * step
  return false
}

function updateRetracting() {
  if (!isRetracting) {
    return
  }

  const count = connectedPoints.length
  let targetDot = connectedPoints[count - 1]
  if (isPullingBack) {
    targetDot = connectedPoints[count - 2]
  }

  const hasArrived = moveEndTowards(getTwoPoint(targetDot))
  if (!hasArrived) {
    return
  }

  if (isPullingBack) {
    connectedPoints.pop()
  } else {
    isPullingBack = true
  }

  if (connectedPoints.length === 1) {
    connectedPoints = []
    isPullingBack = false
    isRetracting = false
  }
}

function drawBackground() {
  ctx.fillStyle = "black"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
}

function drawPoints() {
  ctx.fillStyle = "white"

  for (let i = 0; i < totalPoints; i++) {
    const point = getTwoPoint(i)

    ctx.beginPath()
    ctx.arc(point.x, point.y, shapeSize * 0.1, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawLine() {
  if (connectedPoints.length === 0) {
    return
  }

  ctx.strokeStyle = "white"
  ctx.lineWidth = shapeSize * 0.4
  ctx.lineCap = "round"
  ctx.lineJoin = "round"

  let dotsToDraw = connectedPoints.length
  if (isPullingBack) {
    dotsToDraw = dotsToDraw - 1
  }

  ctx.beginPath()
  for (let i = 0; i < dotsToDraw; i++) {
    const point = getTwoPoint(connectedPoints[i])

    if (i === 0) {
      ctx.moveTo(point.x, point.y)
    } else {
      ctx.lineTo(point.x, point.y)
    }
  }

  if (isDrawing || isPullingBack || connectedPoints.length < totalPoints) {
    ctx.lineTo(mouseX, mouseY)
  }
  ctx.stroke()
}

function pressMouse(x, y) {
  const count = connectedPoints.length

  if (count === totalPoints) {
    const lastPoint = connectedPoints[count - 1]
    if (getDistanceToPoint(x, y, lastPoint) < getSnapDistance()) {
      isPullingBack = true
      startDrawing(x, y)
    }
    return
  }

  const startPoint = findPointNearMouse(x, y)
  if (startPoint !== -1) {
    connectedPoints = [startPoint]
    isPullingBack = false
    startDrawing(x, y)
  }
}

function moveMouse(x, y) {
  if (isDrawing) {
    mouseX = x
    mouseY = y
    updateConnectedPoints(x, y)
  }
}

function releaseMouse() {
  if (isDrawing) {
    isRetracting = true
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
  drawBackground()
  drawLine()
  drawPoints()
}

window.addEventListener("resize", resizeCanvas)

resizeCanvas()
run(update)