import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_NODES,
  asksNearby,
  asksPrivate,
  NOT_TESTED,
  bootstrapOf,
  keepListed,
  reachOf,
  refusalOf,
  sectionOf,
  sendable
} from '../src/screens/settings/bootstrapRules.ts'

const A = '203.0.113.10:49742'
const B = '198.51.100.20:49742'
const reply = (fields: Record<string, unknown>) => ({
  type: 'bootstrap',
  nodes: [A],
  mode: 'public',
  active: { nodes: [], mode: 'public' },
  restart: false,
  ...fields
})

test('the worker’s reply is the nodes, the mode and whether a restart is waiting', () => {
  assert.deepEqual(bootstrapOf(reply({ nodes: [A, B], mode: 'private', restart: true })), {
    nodes: [A, B],
    mode: 'private',
    restart: true
  })
  assert.deepEqual(bootstrapOf(reply({})), { nodes: [A], mode: 'public', restart: false })
})

test('anything else is not a reply', () => {
  assert.equal(bootstrapOf(null), null)
  assert.equal(bootstrapOf({ type: 'network', nodes: [A] }), null)
  assert.equal(bootstrapOf({ type: 'bootstrap' }), null, 'no list')
  assert.equal(bootstrapOf({ type: 'bootstrap', nodes: 'A' }), null)
})

test('a reply is cleaned: strings only, once each, at most the worker’s limit', () => {
  const many = Array.from({ length: 20 }, (_, i) => `192.0.2.${i}:49742`)
  assert.deepEqual(bootstrapOf(reply({ nodes: [A, 7, null, '', A, B] }))?.nodes, [A, B])
  assert.equal(bootstrapOf(reply({ nodes: many }))?.nodes.length, MAX_NODES)
  assert.equal(bootstrapOf(reply({ nodes: ['x'.repeat(301)] }))?.nodes.length, 0)
  assert.equal(bootstrapOf(reply({ restart: 'yes' }))?.restart, false)
})

test('with no node listed, or a mode it doesn’t know, the mode is the public network', () => {
  assert.equal(bootstrapOf(reply({ nodes: [], mode: 'private' }))?.mode, 'public')
  assert.equal(bootstrapOf(reply({ mode: 'secret' }))?.mode, 'public')
})

test('the section waits for the worker, a worker from before it never shows one', () => {
  const none = sectionOf(null, false)
  assert.equal(none.shown, false)
  assert.equal(none.empty, false, 'no "No nodes added" before the worker said so')
  assert.equal(none.restart, false)
})

test('the modes are off with no node, and on with one', () => {
  const empty = sectionOf(bootstrapOf(reply({ nodes: [] })), false)
  assert.equal(empty.shown, true)
  assert.equal(empty.empty, true)
  assert.equal(empty.modesOn, false)
  assert.equal(empty.privateOn, false)
  assert.equal(empty.count, 0)
  const one = sectionOf(bootstrapOf(reply({ mode: 'private' })), false)
  assert.equal(one.empty, false)
  assert.equal(one.modesOn, true)
  assert.equal(one.privateOn, true)
  assert.equal(one.mode, 'private')
  assert.equal(one.count, 1)
})

test('with multicast the modes are on with no node, but the private DHT still needs one', () => {
  const empty = sectionOf(bootstrapOf(reply({ nodes: [] })), true)
  assert.equal(empty.modesOn, true)
  assert.equal(empty.privateOn, false)
  assert.equal(sectionOf(bootstrapOf(reply({})), true).privateOn, true)
})

test('the local network only is a mode of its own, with or without nodes', () => {
  assert.equal(bootstrapOf(reply({ mode: 'nearby' }))?.mode, 'nearby')
  assert.equal(bootstrapOf(reply({ nodes: [], mode: 'nearby' }))?.mode, 'nearby')
  const section = sectionOf(bootstrapOf(reply({ nodes: [], mode: 'nearby' })), true)
  assert.equal(section.mode, 'nearby')
  assert.equal(section.nearbyOn, true)
  assert.equal(sectionOf(bootstrapOf(reply({})), false).nearbyOn, false, 'not without multicast')
})

test('a local network saved without multicast stays shown, so the public one can be picked', () => {
  const stuck = sectionOf(bootstrapOf(reply({ nodes: [], mode: 'nearby' })), false)
  assert.equal(stuck.nearbyOn, true)
  assert.equal(stuck.modesOn, true)
  assert.equal(stuck.privateOn, false)
})

test('the restart line shows only when the saved nodes differ from what runs now', () => {
  assert.equal(sectionOf(bootstrapOf(reply({ restart: true })), false).restart, true)
  assert.equal(sectionOf(bootstrapOf(reply({ restart: false })), false).restart, false)
  assert.equal(sectionOf(bootstrapOf(reply({ nodes: [], restart: true })), false).restart, true)
})

test('a Test is reachable with its round trip, or unreachable', () => {
  const ok = { type: 'bootstrap-node', node: A, reachable: true, ms: 36.6 }
  assert.deepEqual(reachOf(ok), { node: A, reach: { state: 'ok', ms: 37 } })
  assert.deepEqual(reachOf({ ...ok, ms: null }), { node: A, reach: { state: 'ok', ms: null } })
  assert.deepEqual(reachOf({ ...ok, ms: -1 })?.reach.ms, null)
  assert.deepEqual(reachOf({ ...ok, reachable: false, ms: 12 }), {
    node: A,
    reach: { state: 'down', ms: null }
  })
  assert.equal(reachOf({ type: 'bootstrap', node: A }), null)
  assert.equal(reachOf({ type: 'bootstrap-node' }), null)
})

test('only the tests of nodes still listed are kept', () => {
  const reaches = {
    [A]: { state: 'ok' as const, ms: 37 },
    [B]: { state: 'down' as const, ms: null }
  }
  assert.deepEqual(keepListed(reaches, [A]), { [A]: reaches[A] })
  assert.deepEqual(keepListed(reaches, []), {})
  assert.equal(keepListed({}, [A])[A] ?? NOT_TESTED, NOT_TESTED, 'a new node is not tested')
})

test('a refusal says what was wrong, from the worker’s code', () => {
  const refused = (code?: string) =>
    Object.assign(new Error('no'), { reply: { type: 'error', code } })
  assert.equal(refusalOf(refused('invalid-node')), 'invalid-node')
  assert.equal(refusalOf(refused('too-many-nodes')), 'too-many-nodes')
  assert.equal(refusalOf(refused('no-nodes')), 'no-nodes')
  assert.equal(refusalOf(refused()), 'failed')
  assert.equal(refusalOf(refused('something-new')), 'failed')
  assert.equal(refusalOf(new Error('The worker did not answer')), 'failed')
  assert.equal(refusalOf(null), 'failed')
})

test('the field sends what was typed, a node or capy-kit’s line, never nothing', () => {
  assert.equal(sendable(''), false)
  assert.equal(sendable('   '), false)
  assert.equal(sendable('203.0.113.10'), true, 'the worker says it is no address')
  assert.equal(sendable('private 203.0.113.10:49742 198.51.100.20:49742'), true)
})

test('a capy-kit line for the private DHT asks first, unless that mode is on', () => {
  const line = 'private 203.0.113.10:49742 198.51.100.20:49742'
  assert.equal(asksPrivate(line, 'public'), true)
  assert.equal(
    asksPrivate('  private,203.0.113.10:49742', 'public'),
    true,
    'as the worker splits it'
  )
  assert.equal(asksPrivate(line, 'private'), false, 'already private')
  assert.equal(asksPrivate('public 203.0.113.10:49742', 'public'), false)
  assert.equal(asksPrivate('203.0.113.10:49742', 'public'), false, 'one node keeps the mode')
  assert.equal(
    asksPrivate('Private 203.0.113.10:49742', 'public'),
    false,
    'the worker reads it exactly'
  )
  assert.equal(asksPrivate('privately', 'public'), false)
  assert.equal(asksPrivate('', 'public'), false)
})

test('a line for the local network only asks first, unless that mode is on', () => {
  assert.equal(asksNearby('nearby 192.168.1.5:49742', 'public'), true)
  assert.equal(asksNearby('nearby,192.168.1.5:49742', 'private'), true, 'as the worker splits it')
  assert.equal(asksNearby('nearby 192.168.1.5:49742', 'nearby'), false, 'already on')
  assert.equal(asksNearby('192.168.1.5:49742', 'public'), false)
  assert.equal(asksNearby('private 192.168.1.5:49742', 'public'), false)
  assert.equal(asksNearby('nearby', 'public'), false, 'the worker refuses the word alone')
})
