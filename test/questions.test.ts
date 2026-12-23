import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import {
  cleanQuestion,
  cleanView,
  groupsOf,
  mayAsk,
  minutesOf,
  newOnes,
  questionText
} from '../src/screens/call/lib/questions.ts'

const require = createRequire(import.meta.url)
const { COUNT, PER_PERSON, TEXT } = require('capy-worker/lib/limits')

const KEY = 'ab'.repeat(32)
const id = (n: number) => n.toString(16).padStart(32, '0')
const question = (n: number, fields: Record<string, unknown> = {}) => ({
  id: id(n),
  seq: n,
  text: 'Question ' + n,
  momentMs: 1000 * n,
  anon: false,
  by: KEY,
  mine: false,
  votes: 0,
  voted: false,
  answered: false,
  answeredMs: null,
  hidden: false,
  pinned: false,
  ...fields
})

test('the limits are the worker’s: 1 to 300 characters on one line, 1000 a call', () => {
  assert.deepEqual(TEXT.question, { min: 1, max: 300, line: true })
  assert.equal(COUNT.questionsPerCall, 1000)
  assert.equal(COUNT.questionsPerPersonPerCall, 100)
  assert.equal(PER_PERSON.questions, 50000)
})

test('a question is read as the types it should be, anything else dropped', () => {
  assert.deepEqual(
    cleanQuestion(question(1, { votes: 3, voted: true })),
    question(1, { votes: 3, voted: true })
  )
  assert.equal(cleanQuestion({ ...question(1), id: 'nope' }), null)
  assert.equal(cleanQuestion({ ...question(1), text: 7 }), null)
  assert.equal(cleanQuestion(null), null)
  assert.equal(cleanQuestion([]), null)
  const odd = cleanQuestion({ ...question(1), votes: -2, seq: 'x', momentMs: -5, pinned: 'yes' })!
  assert.equal(odd.votes, 0)
  assert.equal(odd.seq, 0)
  assert.equal(odd.momentMs, 0)
  assert.equal(odd.pinned, false)
})

test('an anonymous question names nobody, even if a key came along', () => {
  const anon = cleanQuestion(question(1, { anon: true, by: KEY }))!
  assert.equal(anon.by, '')
  assert.equal(cleanQuestion(question(1, { by: 'not a key' }))!.by, '')
})

test('the moment it was answered counts only for an answered question asked in the call', () => {
  assert.equal(cleanQuestion(question(1, { answered: true, answeredMs: 61000 }))!.answeredMs, 61000)
  assert.equal(cleanQuestion(question(1, { answered: true, answeredMs: 0 }))!.answeredMs, null)
  assert.equal(cleanQuestion(question(1, { answered: false, answeredMs: 61000 }))!.answeredMs, null)
})

test('the view keeps the worker’s order and says what this person may do', () => {
  const view = cleanView({
    questions: [question(2), 'junk', question(1)],
    moderates: true,
    anonymous: 1
  })
  assert.deepEqual(
    view.questions.map((one) => one.seq),
    [2, 1]
  )
  assert.equal(view.moderates, true)
  assert.equal(view.anonymous, false, 'only true is true')
  assert.deepEqual(cleanView(null), { questions: [], moderates: false, anonymous: false })
  assert.deepEqual(cleanView({ questions: 'x' }).questions, [])
})

test('groups: pinned on top, then open, then answered; hidden ones apart', () => {
  const list = cleanView({
    questions: [
      question(1, { pinned: true, answered: true, answeredMs: 5000 }),
      question(2, { votes: 4 }),
      question(3, { votes: 1 }),
      question(4, { answered: true }),
      question(5, { hidden: true, pinned: true })
    ]
  }).questions
  const groups = groupsOf(list)
  assert.deepEqual(
    groups.pinned.map((one) => one.seq),
    [1]
  )
  assert.deepEqual(
    groups.open.map((one) => one.seq),
    [2, 3]
  )
  assert.deepEqual(
    groups.answered.map((one) => one.seq),
    [4]
  )
  assert.deepEqual(
    groups.hidden.map((one) => one.seq),
    [5],
    'a hidden pinned question is only hidden'
  )
})

test('the tab’s dot: a question not seen before and not mine', () => {
  const list = cleanView({
    questions: [question(1), question(2, { mine: true }), question(3)]
  }).questions
  assert.deepEqual(
    newOnes(list, new Set([id(1)])).map((one) => one.seq),
    [3]
  )
  assert.deepEqual(newOnes(list, new Set([id(1), id(3)])), [])
})

test('minutes: answered by their moment, then open by votes; never hidden', () => {
  const list = cleanView({
    questions: [
      question(1, { votes: 1 }),
      question(2, { votes: 5 }),
      question(3, { answered: true, answeredMs: 90000 }),
      question(4, { answered: true, answeredMs: 30000 }),
      question(5, { answered: true }),
      question(6, { hidden: true, votes: 9 })
    ]
  }).questions
  const { answered, open } = minutesOf(list)
  assert.deepEqual(
    answered.map((one) => one.seq),
    [4, 3, 5],
    'answered after the call has no moment and goes last'
  )
  assert.deepEqual(
    open.map((one) => one.seq),
    [2, 1]
  )
})

test('a question is one line of 1 to 300 characters, spaces trimmed', () => {
  assert.equal(questionText('  When\n  do we ship?  '), 'When do we ship?')
  assert.equal(mayAsk('   '), false)
  assert.equal(mayAsk('Why?'), true)
  assert.equal(mayAsk('x'.repeat(300)), true)
  assert.equal(mayAsk('x'.repeat(301)), false)
})
