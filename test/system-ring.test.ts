import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

;(globalThis as any).__DEV__ = false
const ended: string[] = []
const tones: any[] = []
const notices: any[] = []
const system = new Set<string>()
let current: any = null
let onCall: () => void = () => {}
const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
mock.module('react-native', {
  exports: {
    AppState: { currentState: 'background', addEventListener() {} },
    Platform: { OS: 'ios' },
    Vibration: { vibrate() {}, cancel() {} }
  }
})
mock.module(src('store/settings'), { exports: { get: () => undefined } })
mock.module(src('screens/settings/prefs'), { exports: { get: () => undefined } })
mock.module(src('screens/settings/status'), { exports: { current: () => ({ now: 'active' }) } })
mock.module(src('lock/state'), { exports: { lockOn: () => false } })
mock.module(src('store/rooms'), {
  exports: { getRoom: () => ({ name: 'Room' }), roomTitle: () => 'Room' }
})
mock.module(src('store/sharing'), { exports: { isSharing: () => false } })
mock.module(src('i18n'), { exports: { t: (text: string) => text } })
mock.module(src('screens/call/state/store'), {
  exports: { createSignal: () => ({ changed() {}, use() {} }) }
})
mock.module(src('screens/call/state/calls'), {
  exports: {
    mineIn: () => [],
    peopleIn: () => [],
    who: () => ({ name: 'Ana' }),
    onCall: (fn: any) => (onCall = fn)
  }
})
mock.module(src('screens/call/lib/ringRules'), {
  exports: {
    RING_FOR: 30000,
    callerOf: () => null,
    ringOutput: () => ({ sound: true, vibrate: false }),
    createRingRules: () => ({
      current: () => current,
      changed() {},
      stop: () => (current = null),
      reset() {}
    })
  }
})
mock.module(src('screens/call/lib/ringBuzz'), {
  exports: { createBuzzer: () => ({ start() {}, stop() {} }), phoneLetsBuzz: () => false }
})
mock.module(src('screens/call/state/ringNotice'), {
  exports: { show: (what: any) => notices.push(what), hide() {} }
})
mock.module(src('screens/call/media'), {
  exports: {
    media: {
      systemRings: (roomId: string) => system.has(roomId),
      endSystemRing: (roomId: string) => ended.push(roomId),
      tones: {
        ring: (opts: any) => {
          tones.push(opts)
          return { stop() {}, does: { why: 'ring' } }
        }
      }
    }
  }
})

const ring = await import('../src/screens/call/state/ring.ts')
ring.init()

test('a ring the system shows plays no tone of Capy and posts no notice', () => {
  system.add('room')
  current = { id: 1, roomId: 'room', quiet: false, others: [] }
  ring.systemRang()
  assert.deepEqual(tones, [])
  assert.deepEqual(notices, [])
  assert.equal(ring.rangFor('room'), true, 'joined now, it is an incoming call')
})

test('the caller hangs up: the system ring goes too', () => {
  current = null
  onCall()
  assert.deepEqual(ended.splice(0), ['room'])
})

test('answered on another device: the ring here turns quiet, and so does the system one', () => {
  current = { id: 2, roomId: 'room', quiet: true, others: [] }
  onCall()
  assert.deepEqual(ended.splice(0), ['room'])
  current = null
  onCall()
  system.clear()
})

test('without a system ring Capy rings itself', () => {
  current = { id: 3, roomId: 'other', quiet: false, others: [] }
  onCall()
  assert.equal(tones.length, 1)
  assert.equal(notices.length, 1, 'in the background a notice too')
  ring.stop()
})
