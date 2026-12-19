// The reminders after the first run (src/lib/reminders.ts, the desktop's 1.0.17 js/reminders.js):
// the words card comes with the first room, Later puts it off 7 days then 30, a second device
// brings it back, Settings showing the words softens it into "Checked your paper?", the three-word
// check or Don't remind me ends it; Lock Capy and Add a device follow, one at a time, 3 days after
// the first run; an identity with no record (one from before 0.0.4) gets nothing; a linked phone
// gets no words card. Run with `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DAY,
  FIRST_LATER,
  LATER,
  QUIET_START,
  SETTLE,
  cleanRecord,
  neverShownOn,
  nextNudge,
  putOffEntry,
  sawDevicesRecord,
  settleEntry,
  startRecord
} from '../src/lib/reminders.ts'

const T0 = 1_800_000_000_000
const base = { now: T0, lockSet: false as boolean | null, devices: 1 as number | null }

test('an identity with no record gets no card', () => {
  assert.equal(nextNudge({ ...base, record: null, hasRoom: true }), null)
  assert.equal(cleanRecord(undefined), null)
  assert.equal(cleanRecord('x'), null)
})

test('a new identity: the words card comes with the first room, not before', () => {
  const record = startRecord('new', T0)
  assert.equal(nextNudge({ ...base, record, hasRoom: false }), null)
  assert.equal(nextNudge({ ...base, record, hasRoom: true }), 'save')
})

test('once Settings showed the words, the card asks to check three instead', () => {
  const record = startRecord('new', T0)
  assert.equal(nextNudge({ ...base, record, hasRoom: true, shown: true }), 'check')
})

test('the three-word check passed: nothing about the words, ever', () => {
  const record = startRecord('new', T0)
  const later = T0 + 400 * DAY
  assert.equal(nextNudge({ ...base, record, now: later, hasRoom: true, checked: true }), 'lock')
})

test('Later: 7 days the first time, then every 30', () => {
  let record = startRecord('new', T0)
  record = putOffEntry(record, 'words', T0)
  assert.equal(record.words?.state, 'later')
  assert.equal(record.words?.until, T0 + FIRST_LATER)
  assert.equal(record.words?.first, T0)
  assert.equal(nextNudge({ ...base, record, now: T0 + FIRST_LATER - 1, hasRoom: true }), null)
  assert.equal(nextNudge({ ...base, record, now: T0 + FIRST_LATER, hasRoom: true }), 'save')
  const second = T0 + FIRST_LATER
  record = putOffEntry(record, 'words', second)
  assert.equal(record.words?.until, second + LATER)
  assert.equal(record.words?.first, T0, 'the first put-off is remembered')
  // a put-off words card comes back even with no room (it had one when it was shown)
  assert.equal(nextNudge({ ...base, record, now: second + LATER, hasRoom: false }), 'save')
})

test('a second device added while the card is put off brings it back at once', () => {
  let record = startRecord('new', T0)
  record = putOffEntry(record, 'words', T0)
  record = sawDevicesRecord(record, 1, T0)
  assert.equal(nextNudge({ ...base, record, now: T0 + DAY, hasRoom: true }), null)
  const added = T0 + 2 * DAY
  record = sawDevicesRecord(record, 2, added)
  assert.equal(record.words?.until, added)
  assert.equal(nextNudge({ ...base, record, now: added, hasRoom: true, devices: 2 }), 'save')
  // the same count again changes nothing
  assert.equal(sawDevicesRecord(record, 2, added + 1), record)
  // a count below one is nobody's list
  assert.equal(sawDevicesRecord(record, 0, added + 1), record)
})

test("Don't remind me ends the words card for good", () => {
  let record = startRecord('new', T0)
  record = settleEntry(record, 'words', 'never')
  assert.equal(nextNudge({ ...base, record, hasRoom: true }), null)
  assert.equal(nextNudge({ ...base, record, now: T0 + 365 * DAY, hasRoom: true }), 'lock')
})

test('the words typed here (Recovery) start the path with them done', () => {
  const record = startRecord('done', T0)
  assert.equal(nextNudge({ ...base, record, hasRoom: true }), null)
  assert.equal(nextNudge({ ...base, record, now: T0 + QUIET_START, hasRoom: true }), 'lock')
})

test('a linked phone has no words: never the words card, never Add a device', () => {
  const record = startRecord(null, T0)
  assert.equal(record.words, undefined)
  assert.equal(nextNudge({ ...base, record, linked: true, hasRoom: true }), null)
  const settledLock = settleEntry(record, 'lock', 'done')
  assert.equal(
    nextNudge({ ...base, record: settledLock, linked: true, now: T0 + QUIET_START, devices: 1 }),
    null
  )
})

test('the later cards wait 3 days after the first run, and for the words to settle', () => {
  const fresh = startRecord('done', T0)
  assert.equal(nextNudge({ ...base, record: fresh, now: T0 + QUIET_START - 1 }), null)
  assert.equal(nextNudge({ ...base, record: fresh, now: T0 + QUIET_START }), 'lock')
  // the words put off but not for 30 days yet: nothing else comes meanwhile
  let record = startRecord('new', T0)
  record = putOffEntry(record, 'words', T0)
  assert.equal(nextNudge({ ...base, record, now: T0 + 4 * DAY, hasRoom: true }), null)
  assert.equal(nextNudge({ ...base, record, now: T0 + SETTLE, hasRoom: true }), 'save')
  record = putOffEntry(record, 'words', T0 + FIRST_LATER)
  // put off 30 days ago: the words card isn't due, so the next one comes
  const settled = T0 + SETTLE
  assert.equal(record.words!.until > settled, true)
  assert.equal(nextNudge({ ...base, record, now: settled, hasRoom: true }), 'lock')
})

test('Lock Capy: only where no lock is set, and nothing until the lock is known', () => {
  const record = startRecord('done', T0)
  const now = T0 + QUIET_START
  assert.equal(nextNudge({ ...base, record, now, lockSet: null }), null)
  assert.equal(nextNudge({ ...base, record, now, lockSet: true }), 'device')
  assert.equal(nextNudge({ ...base, record, now, lockSet: false }), 'lock')
  const putOff = putOffEntry(record, 'lock', now)
  assert.equal(putOff.lock?.until, now + LATER)
  assert.equal(nextNudge({ ...base, record: putOff, now, lockSet: false }), null)
  assert.equal(nextNudge({ ...base, record: putOff, now: now + LATER, lockSet: false }), 'lock')
})

test('Add a device: on the words device while the account has one, until it has two', () => {
  const record = settleEntry(startRecord('done', T0), 'lock', 'never')
  const now = T0 + QUIET_START
  assert.equal(nextNudge({ ...base, record, now, devices: null }), null)
  assert.equal(nextNudge({ ...base, record, now, devices: 1 }), 'device')
  assert.equal(nextNudge({ ...base, record, now, devices: 2 }), null)
  const never = settleEntry(record, 'device', 'never')
  assert.equal(nextNudge({ ...base, record: never, now, devices: 1 }), null)
})

test('one card at a time, in order: words, then the lock, then a device', () => {
  const record = startRecord('new', T0)
  const now = T0 + 10 * DAY
  assert.equal(nextNudge({ ...base, record, now, hasRoom: true }), 'save')
  const words = settleEntry(record, 'words', 'done')
  assert.equal(nextNudge({ ...base, record: words, now, hasRoom: true }), 'lock')
  const lock = settleEntry(words, 'lock', 'done')
  assert.equal(nextNudge({ ...base, record: lock, now, hasRoom: true }), 'device')
  const device = settleEntry(lock, 'device', 'done')
  assert.equal(nextNudge({ ...base, record: device, now, hasRoom: true }), null)
})

test('a record read from the file keeps only what it should', () => {
  const raw = {
    since: T0,
    devices: 'two',
    words: { state: 'later', until: T0 + DAY, first: T0 },
    lock: { state: 'odd' },
    device: 'x',
    extra: true
  }
  const record = cleanRecord(raw)!
  assert.deepEqual(record, {
    since: T0,
    devices: null,
    words: { state: 'later', until: T0 + DAY, first: T0 }
  })
  assert.deepEqual(cleanRecord({ since: -5 }), { since: 0, devices: null })
})

test('Log out warns when the words were never shown nor checked on a path that started here', () => {
  const record = startRecord('new', T0)
  assert.equal(neverShownOn(record, false, null), true)
  assert.equal(neverShownOn(record, false, T0), false)
  assert.equal(neverShownOn(record, true, null), false)
  assert.equal(neverShownOn(startRecord(null, T0), false, null), false, 'a linked phone')
  assert.equal(neverShownOn(null, false, null), false, 'an identity from before 0.0.4')
})
