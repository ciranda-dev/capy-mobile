import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assignerOf } from '../src/screens/rooms/lib/taskRules.ts'

const ANA = 'a'.repeat(64)
const BEA = 'b'.repeat(64)
const task = (fields: object) => ({ id: 't', title: 'Send the deck', ...fields })

test('a task names who assigned it when that is someone else than its owner', () => {
  assert.deepEqual(assignerOf(task({ owner: ANA, assignedBy: BEA }), ANA), {
    key: BEA,
    mine: false
  })
  assert.deepEqual(assignerOf(task({ owner: BEA, assignedBy: ANA }), ANA), {
    key: ANA,
    mine: true
  })
  assert.equal(assignerOf(task({ owner: ANA, assignedBy: ANA }), ANA), null, 'taken by its owner')
  assert.equal(assignerOf(task({ owner: ANA }), ANA), null, 'from an older app')
  assert.equal(assignerOf(task({ owner: ANA, assignedBy: '' }), ANA), null)
})
