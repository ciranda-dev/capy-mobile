// Your own other devices in a call on the phone (NEXT-ROUND-MOBILE-0.0.4 items 12 and 5; the
// desktop's 15.16): each is a tile of yours, the call isn't "alone" while one is in it, and what they
// send from your own identity key (voice, camera, screen) is kept, not let go of every second as
// before. Run with `npm run test:unit` (Node's own test runner, TypeScript stripped).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aloneIn, deviceTiles } from '../src/screens/call/lib/devices.ts'
import { heardOf } from '../src/media/heard.ts'

const device = (fields: Record<string, unknown> = {}) => ({
  since: 1000,
  speaking: false,
  video: false,
  screen: false,
  ...fields
})

test('each of your other devices is a tile of its own, in the order the worker lists them', () => {
  const tiles = deviceTiles([device({ video: true }), device({ since: 2000, screen: true })])
  assert.deepEqual(
    tiles.map((tile) => [tile.tile, tile.n, tile.video, tile.screen]),
    [
      ['device:1', 1, true, false],
      ['device:2', 2, false, true]
    ]
  )
  assert.deepEqual(deviceTiles([]), [])
})

test('a tile says only what the worker said: anything but true is off', () => {
  const [tile] = deviceTiles([{ since: 5, speaking: 'yes', video: 1, screen: null } as any])
  assert.equal(tile.speaking, false)
  assert.equal(tile.video, false)
  assert.equal(tile.screen, false)
})

test('your other device in the call ends the wait: you are not alone', () => {
  assert.equal(aloneIn(0, 0), true)
  assert.equal(aloneIn(0, 1), false)
  assert.equal(aloneIn(2, 0), false)
})

const me = { key: 'me', me: true }
const ana = { key: 'ana', video: true, screen: false }
const bo = { key: 'bo', video: false, screen: true }

test('the others are heard, and their camera and screen kept while they send them', () => {
  const heard = heardOf([me, ana, bo], [])
  assert.deepEqual([...heard.voices].sort(), ['ana', 'bo'])
  assert.deepEqual([...heard.camera], ['ana'])
  assert.deepEqual([...heard.screen], ['bo'])
})

test('alone on this device, your own key is never kept (no echo of yourself)', () => {
  const heard = heardOf([me, ana], [])
  assert.equal(heard.voices.has('me'), false)
})

test('your other device in the call: your own key is heard, its camera and screen drawn', () => {
  const voice = heardOf([me], [{ video: false, screen: false }])
  assert.equal(voice.voices.has('me'), true)
  assert.equal(voice.camera.has('me'), false)
  assert.equal(voice.screen.has('me'), false)
  const both = heardOf([me, ana], [{ video: true }, { screen: true }])
  assert.equal(both.camera.has('me'), true)
  assert.equal(both.screen.has('me'), true)
  assert.equal(both.voices.has('ana'), true)
})

test('before the worker names you in the call, nothing of your key is kept', () => {
  const heard = heardOf([ana], [{ video: true }])
  assert.equal(heard.voices.has('me'), false)
  assert.equal(heard.camera.size, 1)
})

test('what isn’t a person is skipped', () => {
  const heard = heardOf([null as any, { key: 7 } as any, ana], [])
  assert.deepEqual([...heard.voices], ['ana'])
})
