// What this phone prepares after a call (src/ai/after-plan.ts, the desktop's after-plan.js rules)
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CATCH_UP_FOR,
  foundKinds,
  minutesShown,
  missedOf,
  paused,
  remember,
  rowsAgain,
  rowsFor,
  settled,
  shareOf,
  spokenOf,
  stepsLeft,
  stepsOf,
  worthPreparing
} from '../src/ai/after-plan.ts'

test('a call needs something said', () => {
  assert.equal(spokenOf([{ text: 'hi' }, { text: ' ' }, { text: '' }, null]), 1)
  assert.equal(spokenOf(null), 0)
  assert.equal(worthPreparing([{ text: 'hi' }]), true)
  assert.equal(worthPreparing([{ text: '' }]), false)
})

test('the helpers follow the switches, in order', () => {
  assert.deepEqual(stepsOf({}), ['minutes', 'found', 'chapters'])
  assert.deepEqual(stepsOf({ minutes: false }), ['found', 'chapters'])
  assert.deepEqual(stepsOf({ findings: false, questions: false }), ['minutes', 'chapters'])
  assert.deepEqual(foundKinds({}), ['findings', 'questions'])
  assert.deepEqual(foundKinds({ findings: false }), ['questions'])
})

test('rows: what is done stays done, a switch decides as it is now', () => {
  const fresh = rowsFor({ questions: false })
  assert.equal(fresh.questions.state, 'off')
  const done = { ...fresh, minutes: { state: 'done' as const } }
  const again = rowsAgain(done, {}, null)
  assert.equal(again.minutes.state, 'done')
  assert.equal(again.questions.state, 'waiting', 'turned on again: it waits')
  assert.equal(rowsAgain(done, {}, ['minutes']).minutes.state, 'waiting', 'asked again')
  assert.deepEqual(stepsLeft(again, ['minutes', 'found', 'chapters']), ['found', 'chapters'])
  assert.deepEqual(stepsLeft(null, ['minutes']), ['minutes'])
  assert.equal(settled(again), false)
  assert.equal(settled(null), false)
  const running = { ...again, findings: { state: 'running' as const } }
  assert.equal(paused(running).findings.state, 'waiting')
})

test('a bar only for a count of more than one part', () => {
  assert.equal(shareOf({ state: 'running', done: 1, total: 4 }), 0.25)
  assert.equal(shareOf({ state: 'running', done: 1, total: 1 }), null)
  assert.equal(shareOf({ state: 'running' }), null)
  assert.equal(shareOf({ state: 'done', done: 4, total: 4 }), null)
  assert.equal(shareOf({ state: 'running', done: 5, total: 4 }), null)
})

test('the calls missed are the ones over, said in, recent and not prepared', () => {
  const now = 10 * CATCH_UP_FOR
  const calls = new Map([
    [
      'r',
      [
        { id: 'a', endedAt: now - 1000, segments: 3 },
        { id: 'b', endedAt: now - CATCH_UP_FOR - 1, segments: 3 },
        { id: 'c', endedAt: null, segments: 3 },
        { id: 'd', endedAt: now - 1000, segments: 0 },
        { id: 'e', endedAt: now - 1000, segments: 2 }
      ]
    ]
  ])
  const joined = ['a', 'b', 'c', 'd', 'e', 'x'].map((callId) => ({ roomId: 'r', callId }))
  assert.deepEqual(missedOf(joined, ['e'], calls, now), [{ roomId: 'r', callId: 'a' }])
  assert.deepEqual(missedOf(null, null, calls, now), [])
  assert.deepEqual(remember(['a', 'b'], 'a', 2), ['b', 'a'])
  assert.deepEqual(remember(null, 'a'), ['a'])
})

test('your minutes, written here, before the room’s', () => {
  const mine = { minutes: { summary: 'mine' }, model: 'QWEN3_1_7B_INST_Q4', at: 5 }
  const shared = { summary: 'room', by: 'other' }
  assert.deepEqual(minutesShown(mine, shared, 'me'), {
    minutes: { summary: 'mine', by: 'me', at: 5, model: 'QWEN3_1_7B_INST_Q4' },
    mine: true
  })
  assert.deepEqual(minutesShown(null, shared, 'me'), { minutes: shared, mine: false })
  assert.equal(minutesShown(null, { by: 'me' }, 'me')?.mine, true)
  assert.equal(minutesShown(null, null, 'me'), null)
})
