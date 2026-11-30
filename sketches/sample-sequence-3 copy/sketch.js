
import { createEngine } from "countdown-engine"

const { renderer, run } = createEngine()
const { ctx, canvas } = renderer

run(draw)

function draw() {

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(2, 2);

  ctx.beginPath();
  ctx.moveTo(-90, -130);

  ctx.bezierCurveTo(
    10, -210,
    145, -170,
    110, -75
  );

  ctx.bezierCurveTo(
    85, -25,
    25, -15,
    -15, 0
  );

  ctx.bezierCurveTo(
    85, -25,
    155, 65,
    100, 140
  );

  ctx.bezierCurveTo(
    40, 215,
    -65, 175,
    -105, 125
  );

  ctx.strokeStyle = "black";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 45;

  ctx.stroke();
}
