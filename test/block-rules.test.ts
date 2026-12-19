// Blocks on the phone (0.0.4, D2; src/screens/rooms/lib/blockRules.ts): who may be blocked from their
// card, and the people blocked, from what the worker says. The worker checks every one again. Run
// with `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blockedOf, mayBlockPerson } from '../src/screens/rooms/lib/blockRules.ts'

const KEY = 'ab'.repeat(32)
const OTHER = 'cd'.repeat(32)
const open = {}

test('someone else in an open room may be blocked from their card', () => {
  assert.ok(mayBlockPerson(open, { key: KEY }))
  assert.ok(!mayBlockPerson(open, { key: KEY, me: true }))
  assert.ok(!mayBlockPerson(open, null))
  assert.ok(!mayBlockPerson({ secure: { capacity: 4 } }, { key: KEY }), 'never in a secure room')
  assert.ok(!mayBlockPerson({ banned: true }, { key: KEY }))
  assert.ok(!mayBlockPerson(open, { key: 'nope' }))
})

test('the people blocked, by name, never anyone else', () => {
  const contacts = [
    { key: KEY, name: 'zed', blocked: true, rooms: [{ id: 'r', name: 'Team' }, null] },
    { key: OTHER, name: 'ana', blocked: true },
    { key: 'ef'.repeat(32), name: 'bo', blocked: false },
    { key: 'nope', name: 'x', blocked: true },
    null
  ]
  assert.deepEqual(blockedOf(contacts), [
    { key: OTHER, name: 'ana', rooms: [] },
    { key: KEY, name: 'zed', rooms: [{ id: 'r', name: 'Team' }] }
  ])
  assert.deepEqual(blockedOf('x'), [])
  assert.deepEqual(blockedOf([{ key: KEY, blocked: true }]), [{ key: KEY, name: '', rooms: [] }])
})
