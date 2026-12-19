// Approving the minutes (0.0.11, src/lib/approvals.ts): only the room's shared minutes are
// approved, so the tab tells this phone's own from the room's and the switch shows only when they
// say different things; who approved counts only approvals naming the digest of the words on
// screen; you're named first; the button shows only for a member who may and hasn't; the digest is
// shown short; the confirm turns Approve on once its text was scrolled to the end. Run with
// `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  approvalOf,
  approvalsFor,
  approverOrder,
  blockOf,
  readToEnd,
  sameMinutes,
  shortDigest,
  sourcesOf
} from '../src/lib/approvals.ts'

const ME = 'ab'.repeat(32)
const ANA = 'cd'.repeat(32)
const BO = 'ef'.repeat(32)
const D1 = '1'.repeat(64)
const D2 = '2'.repeat(64)

test('approvals from the worker: keys only, nobody both approving and earlier', () => {
  assert.deepEqual(approvalOf({ digest: D1, by: [ANA, 'x', ANA], earlier: [ANA, BO] }), {
    digest: D1,
    by: [ANA],
    earlier: [BO]
  })
  assert.equal(approvalOf({ digest: 'short', by: [] }), null)
  assert.equal(approvalOf(null), null)
})

test('only approvals of the words on screen count for them', () => {
  const minutes = { summary: 'S', digest: D1, approvedBy: [ANA], approvedEarlier: [] }
  // the pushed approvals name these words: they're the newest
  assert.deepEqual(approvalsFor(minutes, { digest: D1, by: [ANA, BO], earlier: [] })!.by, [ANA, BO])
  // they name other words (the minutes changed): what get-notes said with these
  assert.deepEqual(approvalsFor(minutes, { digest: D2, by: [BO], earlier: [] })!.by, [ANA])
  assert.deepEqual(approvalsFor({ ...minutes, approvedBy: undefined }, null), {
    digest: D1,
    by: [],
    earlier: []
  })
  assert.equal(approvalsFor({ summary: 'S' }, null), null, 'no digest: nothing to approve')
})

test('“Approved by” names you first', () => {
  assert.deepEqual(approverOrder([ANA, ME, BO], ME), [ME, ANA, BO])
  assert.deepEqual(approverOrder([ANA, BO], ME), [ANA, BO])
})

test('the switch shows only when this phone’s own minutes and the room’s say different things', () => {
  const words = { summary: 'We ship Friday', decisions: ['Ship'] }
  const shared = {
    ...words,
    by: ANA,
    at: 1,
    model: 'm',
    digest: D1,
    approvedBy: [],
    mayApprove: true
  }
  assert.ok(sameMinutes(words, shared), 'what get-notes adds about them isn’t their words')
  assert.deepEqual(sourcesOf(words, shared), { both: false, same: true, own: true, shared: true })
  assert.deepEqual(sourcesOf({ summary: 'Other' }, shared), {
    both: true,
    same: false,
    own: true,
    shared: true
  })
  assert.deepEqual(sourcesOf(null, shared), { both: false, same: false, own: false, shared: true })
  assert.deepEqual(sourcesOf(words, null), { both: false, same: false, own: true, shared: false })
})

test('Approve shows for a member who may and hasn’t; muted says why; approved says so', () => {
  const approval = { digest: D1, by: [ANA], earlier: [] }
  assert.deepEqual(blockOf({ approval, me: ME, mayApprove: true, muted: false }), {
    approved: false,
    button: true,
    mutedLine: false
  })
  assert.deepEqual(
    blockOf({ approval: { ...approval, by: [ANA, ME] }, me: ME, mayApprove: true, muted: false }),
    { approved: true, button: false, mutedLine: false }
  )
  assert.deepEqual(blockOf({ approval, me: ME, mayApprove: false, muted: true }), {
    approved: false,
    button: false,
    mutedLine: true
  })
  assert.equal(blockOf({ approval, me: ME, mayApprove: false, muted: false }).button, false)
  assert.equal(blockOf({ approval, me: '', mayApprove: true, muted: false }).button, false)
})

test('the digest short, and the reading guard', () => {
  assert.equal(shortDigest('3f9a2c1e' + '0'.repeat(52) + 'b7d4'), '3f9a2c1e…b7d4')
  assert.equal(shortDigest('nope'), '')
  assert.equal(readToEnd(0, 500, 400), true, 'it fits: nothing to scroll')
  assert.equal(readToEnd(0, 500, 2000), false)
  assert.equal(readToEnd(1480, 500, 2000), true, 'at the end, within a little')
  assert.equal(readToEnd(0, 0, 2000), false, 'not measured yet')
})
