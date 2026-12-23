import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
let busListener: (message: any) => void = () => {}
let meListener: () => void = () => {}
let me: { key: string } | null = { key: 'ana' }
const values: Record<string, any> = {}
const rooms: Record<string, { secure?: object | null }> = { r1: {}, r2: {}, s1: { secure: {} } }
mock.module(src('worker/bus'), {
  exports: {
    on: (fn: (message: any) => void) => {
      busListener = fn
      return () => {}
    },
    request: () => Promise.resolve({})
  }
})
mock.module(src('store/settings'), {
  exports: {
    get: (key: string) => values[key],
    set: (key: string, value: any) => (values[key] = value)
  }
})
mock.module(src('store/me'), {
  exports: {
    getMe: () => me,
    subscribe: (fn: () => void) => {
      meListener = fn
      return () => {}
    }
  }
})
mock.module(src('store/rooms'), { exports: { getRoom: (id: string) => rooms[id] ?? null } })
mock.module(src('screens/call/state/calls'), {
  exports: { nameOf: (_: string, key: string) => key }
})

const missed = await import('../src/screens/call/state/missed.ts')
missed.init()
const done = (summary: string) => ({ phase: 'done' as const, summary, questions: [] })
const saved = () => values.missedRecaps?.ana ?? {}

test('a written summary is kept for who read it, and only for a room that is still here', () => {
  missed.setMissed('c1', 'r1', { phase: 'writing' })
  assert.deepEqual(saved(), {}, 'nothing kept before it is written')
  missed.setMissed('c1', 'r1', done('We ship.'))
  assert.deepEqual(saved().c1, { roomId: 'r1', summary: 'We ship.', questions: [] })
  missed.setMissed('c2', 'gone', done('Late.'))
  missed.setMissed('c3', 's1', done('Secret.'))
  assert.deepEqual(Object.keys(saved()), ['c1'], 'never a room that went, nor a secure one')
})

test('a kept summary comes back as written, and a broken one does not', () => {
  values.missedRecaps.ana.c9 = { roomId: 'r2', summary: 'Kept.', questions: [] }
  values.missedRecaps.ana.c8 = { roomId: 'r2', summary: 'Broken.', questions: 'no' }
  assert.equal(missed.stateOf('c9', 'r2').phase, 'done')
  assert.equal(missed.stateOf('c9', 'r2').summary, 'Kept.')
  assert.equal(missed.stateOf('c8', 'r2').phase, 'idle')
})

test('leaving or erasing a room forgets its summaries and drafts, and no other room’s', () => {
  missed.setMissed('c4', 'r2', done('Other.'))
  missed.setDraft('c1', 'r1', 'Thanks all.')
  missed.setDraft('c4', 'r2', 'Hello.')
  busListener({ type: 'room-erased', roomId: 'r1' })
  assert.equal(saved().c1, undefined)
  assert.equal(saved().c4.summary, 'Other.')
  assert.equal(missed.stateOf('c1', 'r1').phase, 'idle')
  assert.equal(missed.draftOf('c1'), '')
  assert.equal(missed.draftOf('c4'), 'Hello.')
})

test('the newest forty are kept, one written again counting as new', () => {
  for (let i = 0; i < 45; i++) missed.setMissed('n' + i, 'r2', done('n' + i))
  missed.setMissed('n10', 'r2', done('again'))
  const ids = Object.keys(saved())
  assert.equal(ids.length, 40)
  assert.equal(ids.at(-1), 'n10')
  assert.ok(!ids.includes('n0') && ids.includes('n44'), 'the oldest went')
})

test('a log out forgets what is on screen, and erasing the identity what was kept', () => {
  missed.setDraft('c4', 'r2', 'Hello.')
  me = null
  meListener()
  assert.equal(missed.draftOf('c4'), '')
  values.missedRecaps.bia = { x: { roomId: 'r2', summary: 'Hers.', questions: [] } }
  missed.forgetMissed('ana')
  assert.equal(values.missedRecaps.ana, undefined)
  assert.ok(values.missedRecaps.bia.x)
})
