// What you sent that no blind peer holds yet (src/screens/chat/lib/keptRules.ts, 0.0.4 item 9): a
// voice message, a video message or files stay "Sending…", and Capy keeps going in the background,
// until the worker wrote them and a blind peer connected to this phone holds them, as the worker's
// get-blind-peers counts say. Run with `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MOST_MS,
  SETTLE_MS,
  baselineOf,
  holds,
  judge,
  peersOf,
  type Followed
} from '../src/screens/chat/lib/keptRules.ts'

const peer = (bytes: number, mirrored: number, connected = true, key = 'a') => ({
  key,
  connected,
  bytes,
  mirrored
})

test('a blind peer that holds everything this phone gave it holds the send', () => {
  assert.equal(holds([peer(5000, 5000)], null, 1200), true)
})

test('one that still misses some of it does not', () => {
  assert.equal(holds([peer(5000, 4000)], null, 1200), false)
})

test('a blind peer this phone is not connected to says nothing of it', () => {
  assert.equal(holds([peer(5000, 5000, false)], null, 1200), false)
  assert.equal(holds([], null, 1200), false)
})

test('one of two blind peers holding it is enough', () => {
  assert.equal(holds([peer(5000, 10, true, 'a'), peer(5000, 5000, true, 'b')], null, 100), true)
})

test('already missing bytes before the send: held once it misses no more and gained the send', () => {
  // it missed 3000 bytes of an old core before; the send added 1200
  const base = baselineOf([peer(10000, 7000)])
  assert.equal(holds([peer(11200, 7000)], base, 1200), false) // nothing of the send yet
  assert.equal(holds([peer(11200, 7600)], base, 1200), false) // half of it
  assert.equal(holds([peer(11200, 8200)], base, 1200), true) // all of it: missing 3000 again
})

test('catching up on what it missed before is not taken for the send', () => {
  const base = baselineOf([peer(10000, 7000)])
  // it got 1000 of the old bytes and none of the send: it misses 3200, more than before
  assert.equal(holds([peer(11200, 8000)], base, 1200), false)
})

test('a baseline only counts for the blind peer it was measured of', () => {
  const base = baselineOf([peer(10000, 7000, true, 'a')])
  assert.equal(holds([peer(11200, 8200, true, 'b')], base, 1200), false)
})

test("the worker's answer is read defensively", () => {
  assert.deepEqual(peersOf(null), [])
  assert.deepEqual(peersOf([{ key: 'k', connected: true, bytes: '9', mirrored: -4 }, 7, {}]), [
    { key: 'k', connected: true, bytes: 0, mirrored: 0 }
  ])
})

const followed = (over: Partial<Followed> = {}): Followed => ({
  at: 1000,
  written: 2000,
  base: null,
  size: 100,
  ...over
})

test('nothing is judged before the worker wrote all of it and its end entry', () => {
  const peers = [peer(5000, 5000)]
  assert.equal(judge(followed({ written: null }), peers, 9000, 9000), 'wait')
  assert.equal(judge(followed(), peers, 2000 + SETTLE_MS - 1, 9000), 'wait')
  assert.equal(judge(followed(), peers, 2000 + SETTLE_MS, 9000), 'held')
})

test('with no blind peers there is nothing to wait for', () => {
  assert.equal(judge(followed(), [], 5000, 5000), 'none')
})

test('a send is followed for so long at most', () => {
  assert.equal(judge(followed(), [peer(5000, 10)], 5000, 1000 + MOST_MS - 1), 'wait')
  assert.equal(judge(followed(), [peer(5000, 10)], 5000, 1000 + MOST_MS), 'expired')
})
