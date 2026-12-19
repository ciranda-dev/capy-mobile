import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LOST_FRAME_MS, createInFlight } from '../src/media/rules.ts'

test('two frames wait at most, and an answer lets the next one go', () => {
  const frames = createInFlight({ most: 2 })
  assert.equal(frames.take(0), true)
  assert.equal(frames.take(66), true)
  assert.equal(frames.take(133), false)
  assert.equal(frames.size, 2)
  frames.done()
  assert.equal(frames.take(140), true)
  assert.equal(frames.take(200), false)
})

test('a camera at 15 frames a second with an encoder that keeps up never skips', () => {
  const frames = createInFlight({ most: 2 })
  let skipped = 0
  for (let n = 0; n < 15 * 60; n++) {
    const now = Math.round((n * 1000) / 15)
    if (!frames.take(now)) skipped++
    else frames.done()
  }
  assert.equal(skipped, 0)
  assert.equal(frames.size, 0)
})

test('frames nothing comes back for give their places back after LOST_FRAME_MS', () => {
  const frames = createInFlight({ most: 2 })
  assert.equal(frames.take(0), true)
  assert.equal(frames.take(66), true)
  assert.equal(frames.take(LOST_FRAME_MS - 1), false)
  assert.equal(frames.take(LOST_FRAME_MS), true)
  assert.equal(frames.take(LOST_FRAME_MS + 66), true)
  assert.equal(frames.size, 2)
})

test('a slow answer to a frame given up frees no more than one extra place', () => {
  const frames = createInFlight({ most: 2, lostAfter: 500 })
  frames.take(0)
  frames.take(10)
  frames.take(600)
  frames.done()
  assert.equal(frames.size, 0)
  frames.done()
  assert.equal(frames.size, 0)
  assert.equal(frames.take(610), true)
  assert.equal(frames.take(620), true)
  assert.equal(frames.take(630), false)
})

test('reset: a camera turned on again starts with nothing waiting', () => {
  const frames = createInFlight({ most: 2 })
  frames.take(0)
  frames.take(1)
  frames.reset()
  assert.equal(frames.size, 0)
  assert.equal(frames.take(2), true)
})
