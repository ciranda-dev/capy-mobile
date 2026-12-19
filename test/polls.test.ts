// Polls in the room (0.0.11, src/lib/polls.ts): the poll screen's draft held to the worker's own
// limits (capy-worker/lib/limits, as the phone requires it), the vote a tap makes, how a card reads
// the worker's state, and the closes this phone writes for its person's polls once their close time
// passed: only the author's, once each, only while open and theirs to close. The worker and every
// device's apply check it all again. Run with `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import {
  CLOSES,
  barsOf,
  closeCase,
  closesAtOf,
  draftIssues,
  dueCloses,
  eyebrowOf,
  mayAddOption,
  mayRemoveOption,
  newDraft,
  nextChoices,
  nextDue,
  oneLine,
  pollFromDraft,
  pollOf,
  pollStateOf,
  pollText,
  sameChoices
} from '../src/lib/polls.ts'

const require = createRequire(import.meta.url)
const { COUNT, TEXT } = require('capy-worker/lib/limits')

const KEY = 'ab'.repeat(32)
const OTHER = 'cd'.repeat(32)
const T0 = 1_800_000_000_000

test('the limits are the worker’s: 300 for the question, 100 an option, 2 to 10 options', () => {
  assert.deepEqual(TEXT.roomPollQuestion, { min: 1, max: 300, line: true })
  assert.deepEqual(TEXT.roomPollOption, { min: 1, max: 100, line: true })
  assert.equal(COUNT.roomPollOptionsMin, 2)
  assert.equal(COUNT.roomPollOptionsMax, 10)
})

test('a draft needs a question and two different options, empty rows left out', () => {
  const draft = newDraft()
  assert.deepEqual(draft.options, ['', ''])
  assert.equal(draftIssues(draft).ready, false)
  assert.equal(draftIssues({ ...draft, question: 'Lunch?' }).ready, false)
  const two = { ...draft, question: 'Lunch?', options: ['Pizza', 'Sushi', ''] }
  assert.equal(draftIssues(two).ready, true)
  assert.deepEqual(pollFromDraft({ ...two, options: [' Pizza ', 'Sushi', ''] }, T0), {
    question: 'Lunch?',
    options: ['Pizza', 'Sushi'],
    multiple: false,
    closesAt: 0
  })
  // the same option twice, case and spaces aside, is the second one's problem
  const same = draftIssues({ ...two, options: ['Pizza', ' pizza ', 'Sushi'] })
  assert.deepEqual(same.same, [1])
  assert.equal(same.ready, false)
  // a question of spaces is none
  assert.equal(draftIssues({ ...two, question: '   ' }).ready, false)
})

test('over a limit, a draft says so and doesn’t send; nothing is cut', () => {
  const long = 'x'.repeat(TEXT.roomPollQuestion.max + 1)
  const issues = draftIssues({ ...newDraft(), question: long, options: ['a', 'b'] })
  assert.equal(issues.questionOver, true)
  assert.equal(issues.ready, false)
  const option = 'y'.repeat(TEXT.roomPollOption.max + 1)
  const over = draftIssues({ ...newDraft(), question: 'Q', options: ['a', option] })
  assert.deepEqual(over.over, [false, true])
  assert.equal(over.ready, false)
  assert.equal(
    draftIssues({ ...newDraft(), question: 'x'.repeat(300), options: ['a', 'b'] }).ready,
    true
  )
})

test('rows: up to ten, the first two only emptied', () => {
  const nine = { ...newDraft(), options: new Array(9).fill('x') }
  assert.equal(mayAddOption(nine), true)
  assert.equal(mayAddOption({ ...nine, options: new Array(10).fill('x') }), false)
  assert.equal(mayRemoveOption(0), false)
  assert.equal(mayRemoveOption(1), false)
  assert.equal(mayRemoveOption(2), true)
})

test('a one-line field takes a pasted line break as a space', () => {
  assert.equal(oneLine('Lunch\nor\r\ndinner?'), 'Lunch or dinner?')
  assert.equal(oneLine('a\u2028b'), 'a b')
})

test('the close times are this phone’s clock plus the choice, none for When I close it', () => {
  assert.deepEqual(
    CLOSES.map((choice) => choice.id),
    ['never', '1h', '4h', '24h', '3d', '7d']
  )
  assert.equal(closesAtOf('never', T0), 0)
  assert.equal(closesAtOf('1h', T0), T0 + 3_600_000)
  assert.equal(closesAtOf('7d', T0), T0 + 7 * 86_400_000)
  assert.equal(pollFromDraft({ ...newDraft(), closes: '24h' }, T0).closesAt, T0 + 86_400_000)
})

test('a tap moves a one-answer vote, takes it back on the same answer; several toggle', () => {
  assert.deepEqual(nextChoices(false, null, 1), [1])
  assert.deepEqual(nextChoices(false, [1], 2), [2])
  assert.deepEqual(nextChoices(false, [1], 1), [])
  assert.deepEqual(nextChoices(true, null, 2), [2])
  assert.deepEqual(nextChoices(true, [2], 0), [0, 2])
  assert.deepEqual(nextChoices(true, [0, 2], 2), [0])
  assert.deepEqual(nextChoices(true, [0], 0), [])
  assert.ok(sameChoices([2, 0], [0, 2]))
  assert.ok(sameChoices([], null))
  assert.ok(!sameChoices([1], [2]))
})

test('a poll’s message is read as the types it should be', () => {
  const message = {
    id: '001800000000000-0a0b0c0d',
    poll: { question: 'Q?', options: ['a', 'b'], multiple: true, closesAt: T0 }
  }
  assert.deepEqual(pollOf(message), {
    question: 'Q?',
    options: ['a', 'b'],
    multiple: true,
    closesAt: T0
  })
  assert.equal(pollOf({ ...message, locked: true }), null)
  assert.equal(pollOf({ ...message, deleted: true }), null)
  assert.equal(pollOf({ id: 'x', text: '📊 Q?' }), null, 'an older app’s message is its text')
  assert.equal(pollOf({ poll: { question: 'Q', options: ['only'] } }), null)
  assert.equal(pollOf({ poll: { question: 'Q', options: new Array(11).fill('o') } }), null)
  assert.equal(pollOf({ poll: { question: 'Q', options: ['a', 2] } }), null)
  assert.equal(pollOf({ poll: { question: 'Q', options: ['a', 'b'], closesAt: -1 } })!.closesAt, 0)
})

test('the worker’s state is read for the poll’s options, keys only as keys', () => {
  const state = pollStateOf(
    {
      counts: [2, 'x', 1, 9],
      voters: [[KEY, OTHER], [], ['nope', KEY]],
      voted: 3,
      missing: 1,
      everyone: false,
      mine: [0, 7],
      closed: null,
      mayClose: true
    },
    3
  )!
  assert.deepEqual(state.counts, [2, 0, 1])
  assert.deepEqual(state.voters, [[KEY, OTHER], [], [KEY]])
  assert.deepEqual(state.mine, [0], 'a choice past the options is dropped')
  assert.equal(state.mayClose, true)
  const closed = pollStateOf(
    {
      counts: [1, 0],
      voters: [[KEY], []],
      voted: 1,
      missing: 4,
      everyone: true,
      mine: [],
      closed: { by: KEY, at: T0, counted: 1, yours: false },
      mayClose: true
    },
    2
  )!
  assert.equal(closed.missing, 0, 'closed: nobody is still missing')
  assert.equal(closed.everyone, false)
  assert.equal(closed.mayClose, false, 'closed: nothing to close')
  assert.equal(closed.mine, null, 'no choices: no vote')
  assert.deepEqual(closed.closed, { by: KEY, at: T0, counted: 1, yours: false })
  assert.equal(pollStateOf(null, 2), null)
  assert.equal(pollStateOf([], 2), null)
})

test('bars: each option’s share of the people who voted, against the most voted', () => {
  const state = pollStateOf(
    { counts: [2, 1, 0], voters: [[], [], []], voted: 3, mine: [1], closed: null },
    3
  )
  const bars = barsOf(state, 3)
  assert.deepEqual(
    bars.map((bar) => [bar.count, bar.percent, bar.width, bar.mine, bar.top]),
    [
      [2, 67, 1, false, false],
      [1, 33, 0.5, true, false],
      [0, 0, 0, false, false]
    ]
  )
  const closed = barsOf(
    pollStateOf(
      { counts: [2, 2, 0], voted: 4, closed: { by: KEY, at: T0, counted: 4, yours: true } },
      3
    ),
    3
  )
  assert.deepEqual(
    closed.map((bar) => bar.top),
    [true, true, false],
    'a tie lights both'
  )
  assert.deepEqual(
    barsOf(null, 2).map((bar) => bar.percent),
    [0, 0]
  )
  // several answers: shares of people, so they can add up past 100 %
  const several = barsOf(pollStateOf({ counts: [2, 2], voted: 2 }, 2), 2)
  assert.deepEqual(
    several.map((bar) => bar.percent),
    [100, 100]
  )
})

test('the eyebrow and the foot follow the state and the clock, never closing by it', () => {
  assert.deepEqual(eyebrowOf(null), { closed: false, count: 0 })
  const open = pollStateOf({ counts: [1, 0], voted: 1 }, 2)
  assert.deepEqual(eyebrowOf(open), { closed: false, count: 1 })
  const poll = { question: 'Q', options: ['a', 'b'], multiple: false, closesAt: 0 }
  assert.equal(closeCase(poll, open, T0), 'open')
  assert.equal(closeCase({ ...poll, closesAt: T0 + 1 }, open, T0), 'closes')
  assert.equal(closeCase({ ...poll, closesAt: T0 }, open, T0), 'past', 'still open: no close yet')
  const closed = pollStateOf({ counts: [1, 0], voted: 1, closed: { by: KEY, at: T0 } }, 2)
  assert.equal(closeCase({ ...poll, closesAt: T0 + 1 }, closed, T0), 'closed')
})

test('this phone closes only its person’s own open polls past their time, once each', () => {
  const polls = [
    { id: 'a', mine: true, closesAt: T0 - 1, open: true, mayClose: true },
    { id: 'b', mine: false, closesAt: T0 - 1, open: true, mayClose: true }, // an admin: never by itself
    { id: 'c', mine: true, closesAt: T0 + 60_000, open: true, mayClose: true },
    { id: 'd', mine: true, closesAt: T0 - 1, open: false, mayClose: false },
    { id: 'e', mine: true, closesAt: 0, open: true, mayClose: true },
    { id: 'f', mine: true, closesAt: T0 - 5, open: true, mayClose: false }, // muted, gone…
    { id: 'g', mine: true, closesAt: T0, open: true, mayClose: true }
  ]
  assert.deepEqual(dueCloses(polls, T0, new Set()), ['a', 'g'])
  assert.deepEqual(dueCloses(polls, T0, new Set(['a'])), ['g'], 'once each')
  assert.equal(nextDue(polls, T0), T0 + 60_000)
  assert.equal(nextDue(polls.slice(0, 2), T0), null)
})

test('Copy text: the question, then each option with its count', () => {
  const poll = { question: 'Lunch?', options: ['Pizza', 'Sushi'], multiple: false, closesAt: 0 }
  assert.equal(
    pollText(poll, pollStateOf({ counts: [3, 1] }, 2)),
    'Lunch?\n- Pizza (3)\n- Sushi (1)'
  )
  assert.equal(pollText(poll, null), 'Lunch?\n- Pizza (0)\n- Sushi (0)')
})
