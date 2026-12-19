import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  NO_HANDSET,
  far,
  near,
  pickOf,
  sensorWanted,
  systemRoute
} from '../src/media/handset-rules.ts'
import { EAR_BACK_MS, atEar, backFromEar, onAway, setEar } from '../src/media/ear.ts'

const PHONE = ['earpiece', 'speaker'] as const
const routes = [...PHONE]

test('the sensor is read only in a running call, with the switch on and the camera off', () => {
  assert.equal(sensorWanted({ running: true, enabled: true, camera: false }), true)
  assert.equal(sensorWanted({ running: true, enabled: true, camera: true }), false)
  assert.equal(sensorWanted({ running: true, enabled: false, camera: false }), false)
  assert.equal(sensorWanted({ running: false, enabled: true, camera: false }), false)
})

test('near with the speaker: to the earpiece, the speaker remembered', () => {
  const { state, to } = near(NO_HANDSET, 'speaker')
  assert.deepEqual(state, { on: true, before: 'speaker' })
  assert.equal(to, 'earpiece')
})

test('near on the earpiece already: nothing moves, but it is the earpiece’s turn', () => {
  const { state, to } = near(NO_HANDSET, 'earpiece')
  assert.deepEqual(state, { on: true, before: 'earpiece' })
  assert.equal(to, null)
})

test('near with headphones or Bluetooth: nothing moves (only the screen goes off)', () => {
  for (const route of ['wired', 'bluetooth'] as const) {
    const { state, to } = near(NO_HANDSET, route)
    assert.equal(state, NO_HANDSET)
    assert.equal(to, null)
  }
})

test('a second near without a far changes nothing', () => {
  const first = near(NO_HANDSET, 'speaker').state
  const second = near(first, 'earpiece')
  assert.equal(second.state, first)
  assert.equal(second.to, null)
  assert.equal(second.state.before, 'speaker')
})

test('far: back to the speaker, and the call says so', () => {
  const at = near(NO_HANDSET, 'speaker').state
  const { state, to, back } = far(at, { route: 'earpiece', routes, camera: false })
  assert.equal(state, NO_HANDSET)
  assert.equal(to, 'speaker')
  assert.equal(back, 'speaker')
})

test('far when it was on the earpiece already: nothing moves, nothing is said', () => {
  const at = near(NO_HANDSET, 'earpiece').state
  const { state, to, back } = far(at, { route: 'earpiece', routes, camera: false })
  assert.equal(state, NO_HANDSET)
  assert.equal(to, null)
  assert.equal(back, null)
})

test('far with nothing at the ear (headphones, a far twice): nothing', () => {
  const { state, to, back } = far(NO_HANDSET, { route: 'speaker', routes, camera: false })
  assert.equal(state, NO_HANDSET)
  assert.equal(to, null)
  assert.equal(back, null)
})

test('a route that vanished: the call’s own rule (the earpiece for voice, the speaker with the camera)', () => {
  const at = { on: true, before: 'wired' as const }
  const voice = far(at, { route: 'earpiece', routes, camera: false })
  assert.equal(voice.to, null)
  assert.equal(voice.back, null)
  const video = far(at, { route: 'earpiece', routes, camera: true })
  assert.equal(video.to, 'speaker')
  assert.equal(video.back, 'speaker')
})

test('Bluetooth that came while at the ear keeps the sound: the system’s route stays', () => {
  const at = near(NO_HANDSET, 'speaker').state
  assert.equal(systemRoute(at, 'bluetooth'), NO_HANDSET)
  assert.equal(systemRoute(at, 'wired'), NO_HANDSET)
  assert.equal(systemRoute(at, 'earpiece'), at)
  assert.equal(systemRoute(at, 'speaker'), at)
  const after = far(at, { route: 'bluetooth', routes: [...routes, 'bluetooth'], camera: false })
  assert.equal(after.to, null)
  assert.equal(after.back, null)
})

test('the Sound sheet shows the pick, never the sensor’s route', () => {
  const at = near(NO_HANDSET, 'speaker').state
  assert.equal(pickOf(at, 'earpiece'), 'speaker')
  assert.equal(pickOf(NO_HANDSET, 'earpiece'), 'earpiece')
  assert.equal(pickOf(NO_HANDSET, 'bluetooth'), 'bluetooth')
})

test('the lock: back in front from the ear is no time away, a later return is', () => {
  setEar(true)
  assert.equal(atEar(), true)
  assert.equal(backFromEar(), true)
  setEar(false)
  const now = performance.now()
  assert.equal(atEar(), false)
  assert.equal(backFromEar(now + 100), true)
  assert.equal(backFromEar(now + EAR_BACK_MS + 1000), false)
})

test('the lock hears every trip that turned real, never the phone coming away', () => {
  let heard = 0
  const off = onAway(() => heard++)
  setEar(true)
  setEar(false)
  assert.equal(heard, 0)
  setEar(false, true)
  assert.equal(heard, 1)
  setEar(true)
  setEar(false, true)
  assert.equal(heard, 2)
  off()
  setEar(false, true)
  assert.equal(heard, 2)
})
