// The button of a message's room invite card (src/lib/invite.ts inviteButton): Open room once this
// identity is in the room, Joining… while a join of this invite runs, Join room otherwise. Run with
// `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inviteButton } from '../src/lib/invite.ts'

const INVITE = 'y'.repeat(106)
const card = (room?: string) => ({ invite: INVITE, secure: false, ...(room ? { room } : {}) })
const listed =
  (...ids: string[]) =>
  (id: string) =>
    ids.includes(id)

test('an invite of a room this identity is not in joins', () => {
  assert.deepEqual(inviteButton(card(), { joining: null, listed: listed() }), { kind: 'join' })
})

test('the room the worker names opens when it is on the list', () => {
  assert.deepEqual(inviteButton(card('r1'), { joining: null, listed: listed('r1') }), {
    kind: 'open',
    roomId: 'r1'
  })
})

test('a room the worker names but that left the list joins again', () => {
  assert.deepEqual(inviteButton(card('r1'), { joining: null, listed: listed() }), {
    kind: 'join'
  })
})

test('the room a join of this invite ended in opens', () => {
  assert.deepEqual(inviteButton(card(), { joining: null, joined: 'r2', listed: listed('r2') }), {
    kind: 'open',
    roomId: 'r2'
  })
})

test('a join of this invite running says so', () => {
  assert.deepEqual(inviteButton(card(), { joining: INVITE, listed: listed() }), {
    kind: 'joining'
  })
})

test('a join of another invite running leaves this one to join', () => {
  assert.deepEqual(inviteButton(card(), { joining: 'b'.repeat(106), listed: listed() }), {
    kind: 'join'
  })
})

test('a room already open wins over a join still running', () => {
  assert.deepEqual(inviteButton(card('r1'), { joining: INVITE, listed: listed('r1') }), {
    kind: 'open',
    roomId: 'r1'
  })
})
