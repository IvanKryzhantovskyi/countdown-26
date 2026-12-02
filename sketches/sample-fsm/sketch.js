import { createEngine } from "countdown-engine"

const { renderer, input, math, run, finish, } = createEngine()
const { ctx, canvas } = renderer
run(update)

// A finite state machine (FSM):
// the sketch is always in exactly one state.
// Each state has its own behaviour and decides when to switch to another state.
//
//   RELEASING ──press──▶ CHARGING ──bar full──▶ FULL ──after 1s──▶ FINISHED
//      ▲                    │
//      └──────release───────┘

const STATE = {
	RELEASING: "releasing", // button not held, the bar drains
	CHARGING: "charging",   // button held down, the bar fills
	FULL: "full",           // the bar is full, wait a moment
	FINISHED: "finished",   // the sketch is done, finish() was called
}

let state = STATE.RELEASING
let stateTime = 0 // seconds spent in the current state

// always change state through this function,
// so there is one place to reset things when a state starts
function setState(newState) {
	state = newState
	stateTime = 0
}

const fillDuration = 1.5 // seconds of holding to fill the bar
let fill = 0 // 0 = empty, 1 = full


function update(dt) {

	stateTime += dt

	switch (state) {

		case STATE.RELEASING:
			// the bar slowly drains back to empty
			fill = math.moveTowards(fill, 0, dt)

			if (input.isDown()) {
				setState(STATE.CHARGING)
			}
			break

		case STATE.CHARGING:
			fill = math.clamp01(fill + dt / fillDuration)

			if (!input.isPressed()) {
				// released too early: go back
				setState(STATE.RELEASING)
			}
			else if (fill >= 1) {
				setState(STATE.FULL)
			}
			break

		case STATE.FULL:
			if (stateTime > 1) {
				setState(STATE.FINISHED)
				finish() // stops the loop, so the frame drawn below is the last one
			}
			break

		case STATE.FINISHED:
			break
	}

	draw()
}


function draw() {

	// background shows when the sketch is finished
	ctx.fillStyle = state === STATE.FINISHED ? "red" : "white"
	ctx.fillRect(0, 0, canvas.width, canvas.height)

	// bar
	const w = canvas.width * 0.6
	const h = canvas.height * 0.1
	const x = (canvas.width - w) / 2
	const y = (canvas.height - h) / 2

	ctx.fillStyle = "lightgray"
	ctx.fillRect(x, y, w, h)

	ctx.fillStyle = "black"
	ctx.fillRect(x, y, w * fill, h)

	// debug: show the current state
	ctx.fillStyle = "gray"
	ctx.textBaseline = "top"
	ctx.textAlign = "left"
	ctx.font = `36pt`
	ctx.fillText(state, 20, 20)
}
