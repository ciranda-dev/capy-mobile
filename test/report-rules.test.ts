// Reports on the phone (0.0.4, D2; src/screens/rooms/lib/reportRules.ts): what may be reported, and
// what a report's card offers whoever runs the room, from what the worker says. The worker checks
// every one again. Run with `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  REASONS,
  editedSinceOf,
  mayReportMessage,
  mayReportPerson,
  reasonLabel,
  reportActions,
  reportsOf,
  snapshotLine,
  type Report
} from '../src/screens/rooms/lib/reportRules.ts'

const KEY = 'ab'.repeat(32)
const OTHER = 'cd'.repeat(32)
const open = { secure: null, banned: false }
const message = { id: '001760000000000-0a0b0c0d', from: KEY, verified: true }

test('the reasons are the worker’s, each with its words', () => {
  assert.deepEqual(
    REASONS.map((reason) => reason.id),
    ['spam', 'harassment', 'hate', 'violence', 'sexual', 'other']
  )
  assert.equal(reasonLabel('hate'), 'Hate speech')
  assert.equal(reasonLabel('nope'), 'Something else')
})

test('someone else’s signed message in an open room may be reported, and nothing else', () => {
  assert.ok(mayReportMessage(open, message))
  assert.ok(!mayReportMessage(open, null))
  assert.ok(!mayReportMessage({ secure: { capacity: 2 } }, message), 'a secure room has none')
  assert.ok(!mayReportMessage({ ...open, banned: true }, message), 'nor a room that removed you')
  assert.ok(!mayReportMessage(open, { ...message, mine: true }), 'your own')
  assert.ok(!mayReportMessage(open, { ...message, verified: false }), 'one nobody signed')
  assert.ok(!mayReportMessage(open, { ...message, deleted: true }))
  assert.ok(!mayReportMessage(open, { ...message, locked: true }), 'one this phone can’t read')
  assert.ok(!mayReportMessage(open, { ...message, refused: 'long' }), 'nor one it didn’t take in')
  assert.ok(!mayReportMessage(open, { ...message, left: true }), 'Capy’s own lines')
  assert.ok(!mayReportMessage(open, { ...message, renamed: 'New' }))
  assert.ok(!mayReportMessage(open, { ...message, pictured: 'removed' }))
  assert.ok(!mayReportMessage(open, { ...message, meeting: { id: 'm' } }))
  assert.ok(!mayReportMessage(open, { ...message, from: 'writer' }))
})

test('someone else in an open room may be reported from their card', () => {
  assert.ok(mayReportPerson(open, { key: KEY }))
  assert.ok(!mayReportPerson(open, { key: KEY, me: true }))
  assert.ok(!mayReportPerson(open, { key: KEY, banned: true }), 'nor someone the room removed')
  assert.ok(!mayReportPerson(open, null))
  assert.ok(!mayReportPerson({ secure: { capacity: 4 } }, { key: KEY }), 'never in a secure room')
  assert.ok(!mayReportPerson({ banned: true }, { key: KEY }))
  assert.ok(!mayReportPerson(open, { key: 'nope' }))
})

const report = (fields: Partial<Report> = {}): Report => ({
  id: '001760000000001-0a0b0c0d',
  at: 1,
  reason: 'spam',
  note: '',
  from: { key: OTHER, name: 'cris' },
  target: { key: KEY, name: 'dani', muted: false, banned: false },
  message: { id: message.id, text: 'buy', deleted: false },
  ...fields
})

test('a report’s card offers what whoever runs the room may still do', () => {
  assert.deepEqual(reportActions(report(), true), ['delete', 'mute', 'remove', 'dismiss'])
  assert.deepEqual(reportActions(report(), false), ['delete', 'dismiss'], 'never on an admin')
  assert.deepEqual(reportActions(report({ message: null }), true), ['mute', 'remove', 'dismiss'])
  const deleted = report({ message: { id: message.id, text: '', deleted: true } })
  assert.deepEqual(reportActions(deleted, true), ['mute', 'remove', 'dismiss'])
  const muted = report({ target: { key: KEY, name: 'dani', muted: true, banned: false } })
  assert.deepEqual(reportActions(muted, true), ['delete', 'remove', 'dismiss'])
  const out = report({ target: { key: KEY, name: 'dani', muted: false, banned: true } })
  assert.deepEqual(reportActions(out, true), ['delete', 'dismiss'])
})

test('only what has a report’s shape is listed', () => {
  assert.deepEqual(reportsOf(null), [])
  assert.deepEqual(reportsOf([report(), null, { id: 7 }, { ...report(), message: 'x' }]), [
    report()
  ])
  assert.deepEqual(reportsOf([report({ message: null })]), [report({ message: null })])
})

test('1.0.21: a report says what its text is, and that the message was edited since', () => {
  const said = (fields: object) =>
    snapshotLine({ id: message.id, text: 'buy', deleted: false, ...fields })
  assert.equal(said({ snapshot: 'checked' }), 'Reported text')
  assert.equal(said({ snapshot: 'unchecked' }), 'As the reporter’s Capy saw it; edited again since')
  assert.equal(said({ snapshot: 'refused' }), "The reported text didn't match")
  assert.equal(said({}), '', 'a report from an app before 1.0.21 sealed no text')
  assert.equal(said({ snapshot: 'checked', deleted: true }), '', 'a deleted message says so')
  assert.equal(snapshotLine(null), '')
  const since = { id: message.id, text: 'buy', deleted: false, editedSince: true, now: 'hello' }
  assert.deepEqual(editedSinceOf(since), { now: 'hello' })
  assert.deepEqual(editedSinceOf({ ...since, now: undefined }), { now: '' })
  assert.equal(editedSinceOf({ ...since, editedSince: undefined }), null)
  assert.equal(editedSinceOf({ ...since, deleted: true }), null)
  assert.equal(editedSinceOf(null), null)
  const kept = report({ message: { ...since, snapshot: 'checked', edited: 5 } })
  assert.deepEqual(reportsOf([kept]), [kept], 'the new fields keep a report a report')
})
