import test from 'node:test'
import assert from 'node:assert/strict'
import {
  factsOf,
  hasFacts,
  mayFollowUp,
  missedCall,
  questionsOf
} from '../src/screens/call/lib/recapAi.ts'

const ANA = 'a'.repeat(64)
const BEA = 'b'.repeat(64)
const CARLA = 'c'.repeat(64)
const RECAP = {
  title: 'Beta review',
  host: ANA,
  people: [ANA, BEA],
  decisions: [
    { id: 'd1', text: 'Ship on Friday' },
    { id: 'd2', text: '' }
  ],
  tasks: [
    { id: 't1', title: 'Release notes', owner: CARLA, due: 'Thu' },
    { id: 't2', title: 'Book the room', owner: 'Someone outside' },
    { id: 't3', title: '', owner: ANA }
  ]
}
const call = (fields = {}) => ({ id: 'c1', endedAt: 2, recap: RECAP, ...fields })

test('what you missed is on the room’s newest recap only, for who was not in it', () => {
  const newest = call()
  assert.equal(missedCall([{ id: 'x' }, newest, call({ id: 'c0' })], CARLA), newest)
  assert.equal(missedCall([newest], ANA), null)
  assert.equal(missedCall([call({ endedAt: null })], CARLA), null)
  assert.equal(missedCall(undefined, CARLA), null)
  assert.equal(missedCall([newest], undefined), null)
})

test('the follow-up is for who ran the call', () => {
  assert.equal(mayFollowUp(call(), ANA), true)
  assert.equal(mayFollowUp(call(), BEA), false)
  assert.equal(mayFollowUp(call({ endedAt: null }), ANA), false)
  assert.equal(mayFollowUp(call({ recap: { ...RECAP, host: null } }), ANA), false)
  assert.equal(mayFollowUp(call(), null), false)
  const empty = { ...RECAP, decisions: [], tasks: [] }
  assert.equal(mayFollowUp(call({ recap: empty }), ANA), false)
  assert.equal(mayFollowUp(call({ recap: empty, minutes: { title: 'Beta' } }), ANA), true)
})

test('the model gets names, never keys, and only the minutes’ own fields', () => {
  const names: Record<string, string> = { [ANA]: 'Ana', [BEA]: 'Bea', [CARLA]: 'Carla' }
  const minutes = { title: 'Beta', summary: 'We ship.', openQuestions: ['Who tests?'], by: ANA }
  const facts = factsOf({ recap: RECAP, minutes, me: CARLA, nameOf: (key) => names[key] })
  assert.equal(facts.title, 'Beta review')
  assert.equal(facts.you, 'Carla')
  assert.deepEqual(facts.came, ['Ana', 'Bea'])
  assert.equal('by' in (facts.minutes as object), false)
  assert.deepEqual(facts.decisions, ['Ship on Friday'])
  assert.deepEqual(facts.tasks, [
    { title: 'Release notes', owner: 'Carla', due: 'Thu' },
    { title: 'Book the room', owner: 'Someone outside', due: '' }
  ])
  const bare = factsOf({ recap: {}, minutes: null, me: null, nameOf: () => '' })
  assert.equal(hasFacts(bare), false)
  assert.equal(hasFacts({ ...bare, minutes: { title: ' ', decisions: [] } }), false)
  assert.equal(hasFacts({ ...bare, minutes: { summary: 'We ship.' } }), true)
})

test('each open question goes to the moment it was asked, when it was heard', () => {
  const minutes = { openQuestions: ['Who tests?', ' ', 'Which date?'] }
  const moments = { openQuestions: [{ startMs: 20000 }, null, null] }
  assert.deepEqual(questionsOf(minutes, moments), [
    { text: 'Who tests?', momentMs: 20000 },
    { text: 'Which date?', momentMs: null }
  ])
  assert.deepEqual(questionsOf(null, moments), [])
})
