import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clearsAt, splitStatus } from '../src/screens/settings/statusRules.ts'

test('a status keeps its emoji apart from its words', () => {
  assert.deepEqual(splitStatus('🌴 On vacation'), { emoji: '🌴', text: 'On vacation' })
  assert.deepEqual(splitStatus('🧑‍💻 Deep work'), { emoji: '🧑‍💻', text: 'Deep work' })
  assert.deepEqual(splitStatus('Deep work'), { emoji: '', text: 'Deep work' })
  assert.deepEqual(splitStatus(null), { emoji: '', text: '' })
})

test('each choice clears at its time, this week on Sunday night', () => {
  const monday = new Date(2026, 11, 21, 9, 0)
  assert.equal(clearsAt('30m', monday), monday.getTime() + 30 * 60 * 1000)
  assert.equal(clearsAt('1h', monday), monday.getTime() + 60 * 60 * 1000)
  const today = new Date(clearsAt('today', monday))
  assert.deepEqual([today.getDate(), today.getHours(), today.getMinutes()], [21, 23, 59])
  const week = new Date(clearsAt('week', monday))
  assert.deepEqual([week.getDay(), week.getDate()], [0, 27])
  assert.equal(new Date(clearsAt('week', new Date(2026, 11, 27, 10))).getDate(), 27)
  assert.equal(clearsAt('never', monday), 0)
})
