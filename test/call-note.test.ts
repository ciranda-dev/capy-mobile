import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const listeners: ((message: any) => void)[] = []
const chimes: string[] = []
const said: string[] = []
;(globalThis as any).__DEV__ = false
mock.module('react-native', {
  exports: { AccessibilityInfo: { announceForAccessibility: (text: string) => said.push(text) } }
})
mock.module(src('i18n'), {
  exports: {
    t: (text: string, vars?: Record<string, unknown>) =>
      text
        .split('|')[0]
        .replace(/\{(\w+)\}/g, (all, key) => (vars && key in vars ? String(vars[key]) : all))
  }
})
mock.module(src('worker/bus'), {
  exports: {
    on: (fn: (message: any) => void) => {
      listeners.push(fn)
      return () => {}
    },
    send() {}
  }
})
mock.module(src('store/me'), { exports: { getMe: () => null, tagOf: () => '' } })
mock.module(src('store/rooms'), {
  exports: { getRoom: () => null, nameOf: (_: unknown, key: string) => key }
})
mock.module(src('screens/call/media'), {
  exports: { media: { tones: { chime: (kind: string) => chimes.push(kind) } } }
})

const { callNote } = await import('../src/screens/call/lib/callNote.ts')
const calls = await import('../src/screens/call/state/calls.ts')
const { noticeFor, setPresent } = await import('../src/screens/call/state/ringback.ts')

const person = (fields: Record<string, unknown>) => ({
  me: false,
  recording: false,
  studio: false,
  voices: false,
  name: '',
  ...fields
})

test('the call says who records, in studio mode, or tells voices apart, as a computer does', () => {
  assert.equal(callNote([person({ name: 'Ana' })]), '')
  assert.equal(callNote([person({ name: 'Ana', recording: true })]), 'Ana is recording')
  assert.equal(
    callNote([
      person({ name: 'Ana', recording: true }),
      person({ name: 'Bruno', recording: true })
    ]),
    'Ana and Bruno are recording'
  )
  assert.equal(
    callNote([person({ me: true, recording: true }), person({ name: 'Ana', recording: true })]),
    'You and Ana are recording'
  )
  assert.equal(
    callNote([
      person({ name: 'Ana', recording: true }),
      person({ name: 'Bruno', recording: true }),
      person({ name: 'Carla', recording: true })
    ]),
    'Ana, Bruno and Carla are recording'
  )
  assert.equal(
    callNote([
      person({ me: true, recording: true }),
      person({ name: 'Ana', recording: true }),
      person({ name: 'Bruno', recording: true })
    ]),
    'You, Ana and Bruno are recording'
  )
  assert.equal(
    callNote([person({ name: 'Ana', recording: true, studio: true })]),
    'Ana is recording in studio mode',
    'studio mode is said once'
  )
  assert.equal(
    callNote([person({ name: 'Ana', recording: true }), person({ name: 'Cris', voices: true })]),
    'Ana is recording · Cris’s computer is telling apart the voices of the people with them'
  )
})

test('several computers telling voices apart are named in one line', () => {
  assert.equal(
    callNote([person({ name: 'Ana', voices: true }), person({ name: 'Bruno', voices: true })]),
    'The computers of Ana and Bruno are telling apart the voices of the people with them'
  )
  assert.equal(
    callNote([
      person({ name: 'Ana', voices: true }),
      person({ name: 'Bruno', voices: true }),
      person({ name: 'Carla', voices: true })
    ]),
    'The computers of Ana, Bruno and Carla are telling apart the voices of the people with them'
  )
})

test('a call person carries recording, studio and voices, and someone new is heard and announced', () => {
  calls.init()
  const send = (people: any[]) => {
    for (const fn of listeners) fn({ type: 'call', roomId: 'r', people })
  }
  send([{ key: 'a', recording: true }, { key: 'b' }])
  assert.deepEqual(
    calls.peopleIn('r').map((one) => [one.key, one.recording, one.studio, one.voices]),
    [
      ['a', true, false, false],
      ['b', false, false, false]
    ]
  )
  setPresent([])
  noticeFor(calls.peopleIn('r'), calls.callNoteIn('r'))
  assert.deepEqual(chimes, ['record'], 'joining a call someone records')
  assert.equal(said.length, 1)
  noticeFor(calls.peopleIn('r'), calls.callNoteIn('r'))
  assert.deepEqual(chimes, ['record'], 'not again while it goes on')
  send([
    { key: 'a', recording: true },
    { key: 'b', voices: true }
  ])
  noticeFor(calls.peopleIn('r'), calls.callNoteIn('r'))
  assert.deepEqual(chimes, ['record', 'record'], 'a computer that starts telling voices apart')
  assert.match(said[1], /telling apart the voices/)
  send([
    { key: 'a', recording: true },
    { key: 'b', voices: true, recording: true }
  ])
  noticeFor(calls.peopleIn('r'), calls.callNoteIn('r'))
  assert.equal(chimes.length, 3, 'recording on a computer already telling voices apart')
  send([{ key: 'a', recording: true }])
  noticeFor(calls.peopleIn('r'), calls.callNoteIn('r'))
  assert.equal(chimes.length, 3, 'someone who stops is not a start')
  send([{ key: 'a', recording: true, studio: true }])
  noticeFor(calls.peopleIn('r'), calls.callNoteIn('r'))
  assert.equal(chimes.length, 4, 'studio mode is a start too')
  setPresent([])
  noticeFor(calls.peopleIn('r'), calls.callNoteIn('r'))
  assert.equal(chimes.length, 5, 'joining again is told again')
  assert.equal(calls.recordingIn('r'), true, 'studio mode is recording')
  send([{ key: 'b', voices: true }])
  assert.equal(calls.recordingIn('r'), false, 'telling voices apart records nothing')
  send([{ key: 'b', studio: true }])
  assert.equal(calls.recordingIn('r'), true, 'studio mode alone is recording too')
})
