// The composer's camera button held down (src/screens/chat/lib/hold.ts, the desktop's chat/hold.js):
// letting go stops it into the review (0.0.4 item 10: nothing goes by itself), sliding away first
// throws it away, a slip keeps nothing, a let-go before the camera woke opens the panel, the time
// left shows near the end, and it stops by itself at 2:00.
// Run with `npm run test:unit` (Node's own test runner, the TypeScript stripped by Node).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_MS,
  MIN_HELD_MS,
  NEAR_MS,
  SLIDE_CANCEL,
  atLimit,
  onLetGo,
  slidAway,
  timeLeft
} from '../src/screens/chat/lib/hold.ts'

test('sliding toward the start of the field throws it away, the other way does not', () => {
  assert.equal(slidAway(-SLIDE_CANCEL - 1, false), true)
  assert.equal(slidAway(-SLIDE_CANCEL + 1, false), false)
  assert.equal(slidAway(SLIDE_CANCEL + 50, false), false)
})

test('in Arabic the start of the field is on the right', () => {
  assert.equal(slidAway(SLIDE_CANCEL + 1, true), true)
  assert.equal(slidAway(-SLIDE_CANCEL - 1, true), false)
})

test('the time left shows only near the end, and never below zero', () => {
  assert.equal(timeLeft(0), null)
  assert.equal(timeLeft(MAX_MS - NEAR_MS - 1), null)
  assert.equal(timeLeft(MAX_MS - NEAR_MS), NEAR_MS)
  assert.equal(timeLeft(MAX_MS - 5000), 5000)
  assert.equal(timeLeft(MAX_MS + 900), 0)
})

test('it stops by itself at the most a video message holds', () => {
  assert.equal(atLimit(MAX_MS - 1), false)
  assert.equal(atLimit(MAX_MS), true)
})

test('letting go stops what it recorded into the review, never sends it', () => {
  assert.equal(onLetGo({ phase: 'recording', cancel: false, elapsed: 4000 }), 'review')
})

test('slid away, nothing goes, whether it records yet or not', () => {
  assert.equal(onLetGo({ phase: 'recording', cancel: true, elapsed: 4000 }), 'discard')
  assert.equal(onLetGo({ phase: 'opening', cancel: true, elapsed: 0 }), 'discard')
})

test('let go before the camera woke: the panel opens to record with its own button', () => {
  assert.equal(onLetGo({ phase: 'opening', cancel: false, elapsed: 0 }), 'panel')
})

test('a slip of the finger keeps nothing', () => {
  assert.equal(onLetGo({ phase: 'recording', cancel: false, elapsed: MIN_HELD_MS - 1 }), 'short')
  assert.equal(onLetGo({ phase: 'recording', cancel: false, elapsed: MIN_HELD_MS }), 'review')
})

test('once it is stopping into the review, letting go changes nothing', () => {
  assert.equal(onLetGo({ phase: 'stopping', cancel: true, elapsed: 9000 }), 'none')
})
