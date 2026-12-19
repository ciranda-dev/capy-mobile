// Find a time (0.0.11, src/lib/proposals.ts): the worker's proposals read as the types they should
// be, the times a schedule form may propose (2 to 8, none twice, none passed), the marks a tap makes
// and when they go (the worker takes an answer for every time at once, so marks wait on the phone;
// a passed time nobody marked goes as No), what a card is now, its tallies, and the Pick sheet's
// order. Only the organizer picks; the worker and every device's apply check it again. Run with
// `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  answeredOf,
  answerersOf,
  answersToSend,
  caseOf,
  markedCount,
  marksOf,
  mayAddSlot,
  mayRemoveSlot,
  nextSlot,
  pickOrder,
  plusDays,
  proposalOf,
  slotIssues,
  tallyOf,
  tallyParts,
  withMark
} from '../src/lib/proposals.ts'

const ORG = 'ab'.repeat(32)
const ANA = 'cd'.repeat(32)
const BO = 'ef'.repeat(32)
const T0 = 1_800_000_000_000
const H = 3_600_000

const raw = {
  id: '001800000000000-0a0b0c0d',
  organizer: ORG,
  at: T0,
  title: 'Design review',
  description: '',
  tz: 'Europe/Lisbon',
  minutes: 30,
  repeat: { freq: 'none' },
  agenda: [],
  template: 'meeting',
  slots: [
    { date: '2027-01-12', time: '14:00' },
    { date: '2027-01-13', time: '10:00' },
    { date: '2027-01-14', time: '09:30' }
  ],
  answers: {
    counts: [
      [0, 1, 3],
      [2, 0, 1],
      [0, 0, 0]
    ],
    voters: [
      [[], [BO], [ORG, ANA, 'nope']],
      [[ANA, BO], [], [ORG]],
      [[], [], []]
    ],
    voted: 4,
    missing: 2,
    everyone: false,
    mine: [2, 0, 1],
    closed: null
  },
  picked: null,
  mayPick: true,
  mayCancel: true
}

test('a proposal from the worker is read as the types it should be', () => {
  const proposal = proposalOf(raw)!
  assert.equal(proposal.slots.length, 3)
  assert.deepEqual(proposal.answers.counts[0], [0, 1, 3])
  assert.deepEqual(proposal.answers.voters[0][2], [ORG, ANA], 'only keys')
  assert.deepEqual(proposal.answers.mine, [2, 0, 1])
  assert.equal(proposal.mayPick, true)
  assert.equal(proposalOf({ ...raw, organizer: 'x' }), null)
  assert.equal(proposalOf({ ...raw, slots: raw.slots.slice(0, 1) }), null, 'one time is none')
  assert.equal(proposalOf({ ...raw, slots: new Array(9).fill(raw.slots[0]) }), null)
  assert.equal(proposalOf({ ...raw, slots: [...raw.slots, { date: 'soon', time: '9' }] }), null)
  // a level for every time or none
  const short = proposalOf({ ...raw, answers: { ...raw.answers, mine: [2] } })!
  assert.equal(short.answers.mine, null)
  // picked or closed: nothing more to pick or call off
  const picked = proposalOf({
    ...raw,
    picked: 1,
    answers: { ...raw.answers, closed: { by: ORG, at: T0, counted: 4, yours: true } }
  })!
  assert.equal(picked.picked, 1)
  assert.equal(picked.mayPick, false)
  assert.equal(picked.mayCancel, false)
  assert.equal(picked.answers.missing, 0)
})

test('the form proposes 2 to 8 times, none twice and none passed; a new row is a day on', () => {
  assert.equal(plusDays('2027-01-31', 1), '2027-02-01')
  assert.equal(plusDays('2028-02-28', 1), '2028-02-29')
  assert.deepEqual(nextSlot({ date: '2027-12-31', time: '09:30' }), {
    date: '2028-01-01',
    time: '09:30'
  })
  const slots = [
    { date: '2027-01-12', time: '14:00' },
    { date: '2027-01-13', time: '14:00' }
  ]
  assert.equal(slotIssues(slots, [T0 + H, T0 + 25 * H], T0).ready, true)
  assert.deepEqual(slotIssues(slots, [T0 + H, T0 + H], T0).same, [1])
  assert.deepEqual(slotIssues(slots, [T0 - H, T0 + H], T0).past, [0])
  assert.equal(slotIssues(slots.slice(0, 1), [T0 + H], T0).ready, false)
  assert.equal(slotIssues(slots, [T0 + H, NaN], T0).ready, false, 'a time the zone can’t say')
  assert.equal(mayAddSlot(new Array(7).fill(slots[0])), true)
  assert.equal(mayAddSlot(new Array(8).fill(slots[0])), false)
  assert.equal(mayRemoveSlot(1), false)
  assert.equal(mayRemoveSlot(2), true)
})

test('marks wait on the phone until every time that hasn’t passed has one', () => {
  const passed = [false, false, true]
  let marks = marksOf(null, null, 3)
  assert.deepEqual(marks, [null, null, null])
  marks = withMark(marks, 0, 2)
  assert.equal(answersToSend(marks, passed), null)
  assert.deepEqual(markedCount(marks, passed), { marked: 1, open: 2 })
  marks = withMark(marks, 1, 1)
  // the passed time nobody marked goes as No: it can't work any more
  assert.deepEqual(answersToSend(marks, passed), ['yes', 'if-needed', 'no'])
  // what was sent is the marks until a draft takes over
  assert.deepEqual(marksOf([2, 0, 1], null, 3), [2, 0, 1])
  assert.deepEqual(marksOf([2, 0, 1], [0, 0, 0], 3), [0, 0, 0])
  assert.deepEqual(answersToSend([2, 0, 1], [false, false, false]), ['yes', 'no', 'if-needed'])
})

test('a card is open, picked, called off, or every time passed (nothing by itself)', () => {
  const instants = [T0 + H, T0 + 2 * H, T0 + 3 * H]
  const open = proposalOf(raw)!
  assert.equal(caseOf(open, instants, T0), 'open')
  assert.equal(caseOf(open, instants, T0 + 4 * H), 'expired')
  const closed = { by: ANA, at: T0, counted: 4, yours: null }
  const cancelled = proposalOf({ ...raw, answers: { ...raw.answers, closed } })!
  assert.equal(caseOf(cancelled, instants, T0), 'cancelled')
  const picked = proposalOf({ ...raw, picked: 0, answers: { ...raw.answers, closed } })!
  assert.equal(caseOf(picked, instants, T0 + 4 * H), 'picked')
})

test('tallies, who answered (Yes first), and the Pick sheet’s order', () => {
  const proposal = proposalOf(raw)!
  assert.deepEqual(tallyOf(proposal, 0), { yes: 3, ifNeeded: 1, no: 0 })
  assert.deepEqual(tallyParts(proposal, 1), [
    ['{count} yes', 1],
    ['{count} no', 2]
  ])
  assert.deepEqual(tallyParts(proposal, 2), [], 'nobody yet')
  assert.deepEqual(answerersOf(proposal, 0), [
    [ORG, 2],
    [ANA, 2],
    [BO, 1]
  ])
  // Yes twice, If needed once, ties by the earlier time
  assert.deepEqual(pickOrder(proposal, [T0 + 3 * H, T0 + H, T0 + 2 * H]), [0, 1, 2])
  const tie = proposalOf({
    ...raw,
    answers: {
      ...raw.answers,
      counts: [
        [0, 2, 0],
        [0, 0, 1],
        [0, 0, 0]
      ]
    }
  })!
  assert.deepEqual(pickOrder(tie, [T0 + 2 * H, T0 + H, T0 + 3 * H]), [1, 0, 2])
  assert.deepEqual(answeredOf(proposal), { answered: 4, total: 6 })
})
