// The call's video on the phone (src/media/rules.ts, used by src/media/call.ts): how often someone's
// picture is drawn (createDrawGate), what your camera sends each person in a big call (shareFor,
// the desktop's adapt.js) and its bitrate's ceiling (createRate's cap). Each measured over a
// minute of frames as they really come: at a camera's pace with the network's jitter.
// Run with `npm run test:unit` (Node's own test runner, the TypeScript stripped by Node).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CAMERA,
  CAMERA_SEND,
  createDrawGate,
  createRate,
  keyEveryOf,
  shareFor
} from '../src/media/rules.ts'

// Frames of a camera at `fps` over `seconds`, each late by up to `jitter` ms (a fixed sequence, so
// every run is the same), in the order they come
function arrivals(fps: number, seconds: number, jitter: number) {
  let seed = 7
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const out: number[] = []
  for (let n = 0; n < fps * seconds; n++) out.push((n * 1000) / fps + random() * jitter)
  return out.sort((a, b) => a - b)
}

// What a gate draws of those frames: how many a second, and the longest wait between two
function drawn(times: number[], take: (now: number) => boolean) {
  let count = 0
  let last: number | null = null
  let gap = 0
  for (const at of times) {
    if (!take(at)) continue
    count++
    if (last !== null) gap = Math.max(gap, at - last)
    last = at
  }
  const seconds = (times[times.length - 1] - times[0]) / 1000
  return { perSecond: count / seconds, gap }
}

// 0.0.3's gate (src/media/call.ts before 0.0.4): drawn once 60 ms passed since the last one drawn
function before() {
  let shownAt = -Infinity
  return (now: number) => {
    if (now - shownAt < 60) return false
    shownAt = now
    return true
  }
}

test('a desktop camera is drawn at the rate it comes, not halved', () => {
  // the desktop sends 24 frames a second up to 4 people, 20 up to 8, 15 past that (adapt.js)
  for (const fps of [15, 20, 24]) {
    const times = arrivals(fps, 60, 12)
    const old = drawn(times, before())
    const gate = createDrawGate()
    const now = drawn(times, (at) => gate.take(at))
    assert.ok(now.perSecond > fps * 0.99, fps + ' a second: ' + now.perSecond.toFixed(1) + ' drawn')
    if (fps >= 20) assert.ok(old.perSecond < fps * 0.8, 'the old gate dropped them')
  }
})

test('a camera faster than the cap loses frames evenly', () => {
  const times = arrivals(60, 60, 4)
  const gate = createDrawGate({ fps: 30 })
  const result = drawn(times, (at) => gate.take(at))
  assert.ok(result.perSecond <= 30.5 && result.perSecond >= 29, String(result.perSecond))
  assert.ok(result.gap <= 50, 'never two in a row left out: ' + result.gap.toFixed(1) + ' ms')
})

test('two frames that come together after a hiccup are both drawn', () => {
  const gate = createDrawGate()
  assert.equal(gate.take(0), true)
  assert.equal(gate.take(42), true)
  assert.equal(gate.take(84), true)
  // the network held two: they come 2 ms apart
  assert.equal(gate.take(170), true)
  assert.equal(gate.take(172), true)
  assert.equal(gate.take(210), true)
})

test('a view that appears draws the next picture whatever came before', () => {
  const gate = createDrawGate({ fps: 10 })
  assert.equal(gate.take(0), true)
  assert.equal(gate.take(5), false)
  gate.reset()
  assert.equal(gate.take(6), true)
})

test('what the camera sends each person shrinks as more take it (adapt.js shareFor)', () => {
  const at = (n: number) => shareFor(n, CAMERA)
  assert.deepEqual(at(1), { max: 600000, longest: 640, framerate: 24 })
  assert.deepEqual(at(4), { max: 600000, longest: 640, framerate: 24 })
  assert.deepEqual(at(5), { max: 480000, longest: 640, framerate: 20 })
  assert.deepEqual(at(8), { max: 300000, longest: 640, framerate: 20 })
  assert.deepEqual(at(9), { max: 266666, longest: 640, framerate: 15 })
  assert.deepEqual(at(13), { max: 184615, longest: 480, framerate: 15 })
  assert.deepEqual(at(40), { max: 150000, longest: 480, framerate: 15 })
  // nobody, or a count the worker didn't give: as for one
  assert.deepEqual(shareFor(0, CAMERA), at(1))
  assert.deepEqual(shareFor(null, CAMERA), at(1))
  // the whole send stays under what a phone's uplink is asked to carry, down to the lowest bitrate
  for (let n = 1; n <= 16; n++) {
    assert.ok(at(n).max * n <= Math.max(CAMERA_SEND, CAMERA.min * n), 'people ' + n)
  }
})

test('the camera never sends 30 frames a second: a worker up to 1.0.18 takes at most 60 in 2 s', () => {
  for (let n = 1; n <= 64; n++) assert.ok(shareFor(n, CAMERA).framerate <= 24)
  assert.equal(keyEveryOf(24), 72) // the desktop's 72 at 24: 3 s
  assert.equal(keyEveryOf(20), 60)
  assert.equal(keyEveryOf(15), 45)
})

test('a lower ceiling takes the bitrate down at once, a higher one lets it climb', () => {
  const rate = createRate({ start: 300000, min: 150000, max: 600000 })
  assert.equal(rate.cap(200000), true)
  assert.equal(rate.bitrate, 200000)
  assert.equal(rate.cap(150000), true)
  assert.equal(rate.bitrate, 150000)
  assert.equal(rate.cap(100000), false) // never under the least
  assert.equal(rate.cap(600000), false)
  rate.update('good', 0)
  let applied: number = rate.bitrate
  for (let now = 2000; now <= 60000; now += 1000) applied = rate.update('good', now) ?? applied
  assert.equal(applied, 600000)
})
