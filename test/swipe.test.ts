import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  EDGE,
  MOST,
  START,
  SWIPE,
  armedAt,
  followOf,
  horizontal,
  startOf,
  startsSwipe
} from '../src/screens/chat/lib/swipe.ts'

type Drag = {
  x0?: number
  dx?: number
  dy?: number
  width?: number
  rtl?: boolean
  android?: boolean
}
const drag = ({
  x0 = 150,
  dx = 30,
  dy = 2,
  width = 390,
  rtl = false,
  android = false
}: Drag = {}) => startsSwipe({ dx, dy, moveX: x0 + dx, width, rtl, android })

test("the finger's start is where it is less how far it went, never PanResponder's x0", () => {
  // x0 is still 0 in onMoveShouldSetPanResponder: React Native sets it at the grant
  const before = { x0: 0, y0: 0, moveX: 180, moveY: 400, dx: 30, dy: 2 }
  assert.equal(startOf(before), 150)
  assert.equal(startsSwipe({ ...before, width: 390, rtl: false, android: false }), true)
  assert.equal(startsSwipe({ ...before, width: 390, rtl: false, android: true }), true)
  assert.equal(
    startsSwipe({ ...before, moveX: 40, dx: 30, width: 390, rtl: false, android: false }),
    false
  )
})

test('a sideways drag toward the middle starts it', () => {
  assert.equal(drag(), true)
})

test('a short drag, or one the other way, does not', () => {
  assert.equal(drag({ dx: START }), false)
  assert.equal(drag({ dx: -30 }), false)
})

test('a vertical scroll never starts it, even one that drifts sideways', () => {
  assert.equal(drag({ dx: 30, dy: 16 }), false)
  assert.equal(drag({ dx: 20, dy: 60 }), false)
})

test('in Arabic it goes to the left, and the back gesture is on the right', () => {
  assert.equal(drag({ rtl: true, dx: -30 }), true)
  assert.equal(drag({ rtl: true, dx: 30 }), false)
  assert.equal(drag({ rtl: true, dx: -30, x0: 390 - EDGE + 1 }), false)
  assert.equal(drag({ rtl: true, dx: -30, x0: 5 }), true)
})

test("a drag that starts at the screen's edge is the back gesture's", () => {
  assert.equal(drag({ x0: EDGE - 1 }), false)
  assert.equal(drag({ x0: EDGE }), true)
})

test('on Android the back gesture is at both edges', () => {
  assert.equal(drag({ android: true, x0: 390 - EDGE + 1 }), false)
  assert.equal(drag({ android: true, x0: 390 - EDGE - 1 }), true)
  assert.equal(drag({ android: false, x0: 390 - EDGE + 1 }), true)
})

test('the bubble follows toward the middle only, and only so far', () => {
  assert.equal(followOf(40, false), 40)
  assert.equal(followOf(-40, false), 0)
  assert.equal(followOf(400, false), MOST)
  assert.equal(followOf(-40, true), -40)
  assert.equal(followOf(40, true), -0)
})

test('letting go past the line replies, short of it springs back', () => {
  assert.equal(armedAt(SWIPE - 1), false)
  assert.equal(armedAt(SWIPE), true)
  assert.equal(armedAt(-SWIPE), true)
})

test("a bubble's own drag (a waveform seeking) holds the swipe off until it ends", () => {
  assert.equal(horizontal.taken(), false)
  const done = horizontal.take()
  assert.equal(horizontal.taken(), true)
  done()
  done()
  assert.equal(horizontal.taken(), false)
})
