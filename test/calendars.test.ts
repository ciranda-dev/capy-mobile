import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const sent: any[] = []
const asked: { message: any; matches: (reply: any) => boolean }[] = []
let listener: (message: any) => void = () => {}
mock.module(src('worker/bus'), {
  exports: {
    on: (fn: (message: any) => void) => {
      listener = fn
      return () => {}
    },
    send: (message: any) => sent.push(message),
    request: (message: any, answer: string | ((reply: any) => boolean)) => {
      const matches = typeof answer === 'function' ? answer : (reply: any) => reply.type === answer
      asked.push({ message, matches })
      return Promise.resolve({ type: 'calendar-imported', ref: message.ref, calendar: {} })
    }
  }
})

const { calendarsOf, lastImported, mayAnswerFromCalendar, MAX_CALENDARS, NO_CALENDARS } =
  await import('../src/screens/settings/calendarRules.ts')
const store = await import('../src/store/calendars.ts')

const work = { id: 'a1', name: 'Work', at: 1_800_000_000_000, events: 212, partial: 2 }
const home = { id: 'b2', name: 'Home', at: 1_800_000_500_000, events: 1, partial: 0 }

test('the worker’s list is each calendar’s name and counts, and whether it opened', () => {
  assert.deepEqual(calendarsOf({ type: 'calendars', locked: false, calendars: [work, home] }), {
    locked: false,
    calendars: [work, home]
  })
  assert.deepEqual(calendarsOf({ type: 'calendars', locked: true, calendars: [] }), {
    locked: true,
    calendars: []
  })
})

test('a malformed calendar is dropped, and the list stops at the worker’s limit', () => {
  const bad = [
    null,
    { ...work, id: '' },
    { ...work, name: 7 },
    { ...work, name: 'x'.repeat(101) },
    { ...work, at: Infinity },
    { ...work, events: -1 },
    { ...work, partial: 1.5 }
  ]
  assert.deepEqual(calendarsOf({ type: 'calendars', calendars: [...bad, home] })?.calendars, [home])
  const many = Array.from({ length: 12 }, (_, i) => ({ ...work, id: 'c' + i }))
  assert.equal(calendarsOf({ type: 'calendars', calendars: many })?.calendars.length, MAX_CALENDARS)
})

test('anything else is not a list', () => {
  assert.equal(calendarsOf(null), null)
  assert.equal(calendarsOf({ type: 'calendar-imported', calendars: [work] }), null)
  assert.equal(calendarsOf({ type: 'calendars' }), null)
})

test('the last import is the newest calendar’s', () => {
  assert.equal(lastImported(NO_CALENDARS), null)
  assert.equal(lastImported({ locked: false, calendars: [work, home] }), home.at)
})

test('a proposal is answered from the calendar only while open, allowed and unanswered', () => {
  const list = { locked: false, calendars: [work] }
  const may = { open: true, blocked: false, answered: false, list }
  assert.equal(mayAnswerFromCalendar(may), true)
  assert.equal(mayAnswerFromCalendar({ ...may, open: false }), false)
  assert.equal(mayAnswerFromCalendar({ ...may, blocked: true }), false)
  assert.equal(mayAnswerFromCalendar({ ...may, answered: true }), false)
  assert.equal(mayAnswerFromCalendar({ ...may, list: NO_CALENDARS }), false)
  assert.equal(mayAnswerFromCalendar({ ...may, list: { locked: true, calendars: [] } }), false)
})

test('a signed-in identity asks for its calendars, and a log out forgets them', () => {
  sent.length = 0
  listener({ type: 'identity', state: 'ready' })
  assert.deepEqual(sent, [{ type: 'get-calendars' }])
  listener({ type: 'calendars', locked: false, calendars: [work] })
  assert.deepEqual(store.calendarsNow().calendars, [work])
  listener({ type: 'identity', state: 'none' })
  assert.equal(store.calendarsNow(), NO_CALENDARS)
})

test('an import sends the picked file and the time zone, and waits for its own reply', async () => {
  asked.length = 0
  await store.importCalendar('/cache/Work.ics', 'Europe/Lisbon')
  const [{ message, matches }] = asked
  assert.equal(message.type, 'import-calendar')
  assert.equal(message.file, '/cache/Work.ics')
  assert.equal(message.tz, 'Europe/Lisbon')
  assert.equal(matches({ type: 'calendar-imported', ref: message.ref }), true)
  assert.equal(matches({ type: 'calendar-imported', ref: 'calendar:other' }), false)
})

test('answering from the calendar names the proposal and waits for its own reply', async () => {
  asked.length = 0
  await store.answerFromCalendar('room-1', 'proposal-1')
  const [{ message, matches }] = asked
  assert.deepEqual(
    { type: message.type, roomId: message.roomId, proposalId: message.proposalId },
    { type: 'answer-from-calendar', roomId: 'room-1', proposalId: 'proposal-1' }
  )
  assert.equal(matches({ type: 'calendar-answered', ref: message.ref }), true)
  assert.equal(matches({ type: 'calendar-answered', ref: 'calendar:other' }), false)
})
