import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const calls: any[] = []
let answer: { room: string; muted: boolean } | null = null
let onCallKit: (event: any) => void = () => {}
const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
mock.module('react-native', { exports: { Platform: { OS: 'ios' } } })
mock.module(src('media/native'), {
  exports: {
    native: {
      callStart: (...args: any[]) => calls.push(['start', ...args]),
      callEnd: () => calls.push(['end']),
      callMuted: (muted: boolean) => calls.push(['muted', muted]),
      endRing: (roomId: string) => calls.push(['endRing', roomId]),
      rungCall: () => Promise.resolve(null),
      takeCallAnswer: () => {
        const roomId = answer
        answer = null
        return Promise.resolve(roomId)
      },
      addListener: (event: string, fn: any) => {
        if (event === 'onCallKit') onCallKit = fn
        return { remove() {} }
      }
    }
  }
})

const {
  reportCall,
  reportMuted,
  reportEnded,
  followCallKit,
  systemRings,
  endSystemRing,
  takeSystemMute
} = await import('../src/media/callkit.ts')

const did: any[] = []
const tick = () => new Promise((resolve) => setImmediate(resolve))

answer = { room: 'rung', muted: false }
followCallKit({
  ringing: () => did.push(['ringing']),
  answer: (roomId) => did.push(['answer', roomId]),
  end: (roomId) => did.push(['end', roomId]),
  mute: (muted) => did.push(['mute', muted])
})

test('a call answered before Capy listened is joined once it does', async () => {
  await tick()
  assert.deepEqual(did.splice(0), [['answer', 'rung']])
  onCallKit({ action: 'answer' })
  await tick()
  assert.deepEqual(did.splice(0), [], 'taken once')
})

test('starting or joining a call reports it, outgoing or answered from its ring', () => {
  calls.length = 0
  reportCall('room', 'Ana', true, false)
  reportCall('other', 'Team', false, true)
  assert.deepEqual(calls, [
    ['start', 'room', 'Ana', true, false],
    ['start', 'other', 'Team', false, true]
  ])
  reportEnded()
})

test('the mute goes to the system once per change, and only during a call', () => {
  calls.length = 0
  reportMuted(true)
  assert.deepEqual(calls, [], 'no call')
  reportCall('room', 'Ana', false, false)
  reportMuted(true)
  reportMuted(true)
  reportMuted(false)
  assert.deepEqual(calls.slice(1), [
    ['muted', true],
    ['muted', false]
  ])
  reportEnded()
})

test('mute and hang up from the system reach the call', () => {
  calls.length = 0
  did.length = 0
  reportCall('room', 'Ana', false, false)
  reportMuted(false)
  onCallKit({ action: 'mute', muted: true })
  assert.deepEqual(did.splice(0), [['mute', true]])
  reportMuted(true)
  assert.deepEqual(calls.slice(1), [['muted', false]], 'the system already shows it muted')
  onCallKit({ action: 'end', room: 'room' })
  assert.deepEqual(did.splice(0), [['end', 'room']])
  reportMuted(false)
  onCallKit({ action: 'mute', muted: false })
  assert.deepEqual(did, [], 'after the end nothing is muted')
  assert.deepEqual(calls.slice(1), [['muted', false]])
})

test('a ring declined on the lock screen is said, so Capy stops ringing too', () => {
  did.length = 0
  onCallKit({ action: 'end', room: 'rung' })
  onCallKit({ action: 'end' })
  assert.deepEqual(did, [['end', 'rung']])
})

test('leaving ends the system call', () => {
  calls.length = 0
  reportCall('room', 'Ana', false, false)
  reportEnded()
  assert.deepEqual(calls.at(-1), ['end'])
})

test('a ring the system shows keeps Capy quiet, and goes when Capy lets its ring go', () => {
  did.length = 0
  calls.length = 0
  onCallKit({ action: 'ringing', room: 'rung' })
  assert.deepEqual(did.splice(0), [['ringing']])
  assert.equal(systemRings('rung'), true)
  assert.equal(systemRings('room'), false)
  endSystemRing('room')
  assert.deepEqual(calls, [], 'not the one ringing')
  endSystemRing('rung')
  assert.deepEqual(calls, [['endRing', 'rung']])
  assert.equal(systemRings('rung'), false)
  onCallKit({ action: 'ringing', room: 'rung' })
  onCallKit({ action: 'answer' })
  assert.equal(systemRings('rung'), false, 'answered: no longer ringing')
})

test('a mute on the lock screen before Capy joined is kept for the join', () => {
  did.length = 0
  onCallKit({ action: 'ringing', room: 'rung' })
  onCallKit({ action: 'answer' })
  onCallKit({ action: 'mute', muted: true })
  assert.deepEqual(
    did.filter(([what]) => what === 'mute'),
    [],
    'no call to mute yet'
  )
  assert.equal(takeSystemMute(), true)
  assert.equal(takeSystemMute(), null, 'taken once')
})

test('joining the room the system rings answers that ring instead of ending it', () => {
  onCallKit({ action: 'ringing', room: 'rung' })
  reportCall('rung', 'Ana', false, true)
  assert.equal(systemRings('rung'), false)
  calls.length = 0
  endSystemRing('rung')
  assert.deepEqual(calls, [])
  reportEnded()
})

test('a mute set on the lock screen before Capy loaded comes with the answer', async () => {
  did.length = 0
  answer = { room: 'rung', muted: true }
  onCallKit({ action: 'answer' })
  await tick()
  assert.deepEqual(did, [['answer', 'rung']])
  assert.equal(takeSystemMute(), true)
})
