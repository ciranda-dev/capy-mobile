// Presenting a PDF from the phone (0.0.11, 11.18): the presenter's own page is the call's, turning
// it says so (deck-go), and why the worker couldn't present a file is said in the desktop's words.
// Run with `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { begin, sync, turn, back, wanted, reasonText } from '../src/screens/call/lib/deckState.ts'

const view = { deck: 'd1', by: 'me', name: 'Plan', pages: 5, page: 1, mine: true }

test("the presenter's page is everyone's: turning it says which page to go to", () => {
  const state = begin(view)
  assert.equal(state.mine, true)
  const step = turn(state, 3)
  assert.equal(step.go, 3, 'the call is told')
  assert.equal(step.state.page, 3)
  assert.equal(step.state.shared, 3)
  assert.equal(turn(step.state, 3).go, null, 'the same page: nothing to say')
  assert.equal(turn(step.state, 99).go, 5, 'kept within the document')
  // the worker's view follows what was said
  const synced = sync(step.state, { ...view, page: 3 })
  assert.equal(synced.page, 3)
  assert.equal(back(synced).page, 3)
})

test('a watcher looks ahead without moving anyone, and asks for the page on screen first', () => {
  const state = begin({ ...view, mine: false, page: 2 })
  const step = turn(state, 4)
  assert.equal(step.go, null)
  assert.equal(step.state.following, false)
  assert.deepEqual(wanted(step.state, () => false).slice(0, 2), [4, 2])
})

test("the worker's reasons in the desktop's words, and a sentence for any other", () => {
  assert.equal(reasonText('not-pdf'), 'That file is not a PDF.')
  assert.equal(reasonText('too-big'), 'That PDF is too big to present.')
  assert.equal(reasonText('password'), 'Capy can’t present a PDF that needs a password.')
  assert.equal(reasonText('unavailable'), 'This device can’t present a PDF.')
  assert.equal(reasonText('unreadable'), 'Capy couldn’t open that PDF.')
  assert.equal(reasonText('late'), 'That PDF took too long to read, so Capy stopped reading it.')
  assert.equal(reasonText('failed'), 'Capy couldn’t open that PDF.')
  assert.equal(reasonText('toString'), 'Capy couldn’t open that PDF.')
  assert.equal(reasonText(undefined), 'Capy couldn’t open that PDF.')
})
