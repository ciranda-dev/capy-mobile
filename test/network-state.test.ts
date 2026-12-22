import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
mock.module(src('i18n'), { exports: { t: (text: string) => text } })

const { nearbyOf, nearbyStripOf, runningModeOf, stateOf, testLineOf } =
  await import('../src/screens/settings/networkState.ts')

const net = (status: string, fields = {}) => ({ status, reason: '', relay: false, ...fields })
const heard = { host: '192.168.1.20', nodes: 3, blocked: false, failed: false }
const blocked = { ...heard, nodes: 0, blocked: true }
const failed = { ...heard, nodes: 0, failed: true }

test('the running mode is a known one from the worker’s active settings', () => {
  assert.equal(
    runningModeOf({ type: 'bootstrap', mode: 'private', active: { mode: 'nearby' } }),
    'nearby'
  )
  assert.equal(runningModeOf({ type: 'bootstrap', active: { mode: 'public' } }), 'public')
  assert.equal(runningModeOf({ type: 'bootstrap', mode: 'nearby' }), null, 'a saved mode only')
  assert.equal(runningModeOf({ type: 'bootstrap', active: { mode: 'lan' } }), null)
  assert.equal(runningModeOf(null), null)
})

test('the local network’s state, and none once the worker is back on the public network', () => {
  assert.deepEqual(nearbyOf({ type: 'nearby', ...heard }), heard)
  assert.deepEqual(nearbyOf({ nodes: -2, host: 7, blocked: 'yes' }), {
    host: null,
    nodes: 0,
    blocked: false,
    failed: false
  })
  assert.equal(nearbyOf({ type: 'nearby' }), null)
  assert.equal(nearbyOf(null), null)
})

test('the nearby mode reads as the local network only', () => {
  const state = stateOf(net('nearby'), 'nearby', heard, 'ios')
  assert.equal(state.tone, 'ok')
  assert.equal(state.title, 'On the local network')
  assert.equal(state.pill, 'Local network only')
})

test('the public mode on the local network says the internet is gone', () => {
  const state = stateOf(net('nearby'), 'public', heard, 'android')
  assert.equal(state.tone, 'warn')
  assert.equal(state.title, 'No internet')
  assert.equal(state.pill, 'Using the local network')
})

test('looking for devices is said while the local network starts', () => {
  assert.equal(stateOf(net('checking'), 'nearby', null, 'ios').pill, 'Local network only')
  assert.equal(stateOf(net('checking'), 'public', heard, 'ios').pill, 'Using the local network')
  for (const state of [
    stateOf(net('checking'), 'nearby', null, 'ios'),
    stateOf(net('checking'), 'public', heard, 'ios')
  ]) {
    assert.equal(state.line, 'Looking for other devices on this network…')
  }
  assert.equal(stateOf(null, null, null, 'ios').pill, 'Joining the network')
})

test('offline names the local network’s cause when the worker knows it', () => {
  const ios = stateOf(net('offline'), 'nearby', blocked, 'ios')
  assert.equal(ios.pill, 'Capy can’t use the local network')
  assert.match(ios.line, /Privacy & Security → Local Network/)
  const android = stateOf(net('offline'), 'public', blocked, 'android')
  assert.equal(android.pill, 'Capy can’t use the local network')
  assert.match(android.line, /app settings/)
  assert.equal(
    stateOf(net('offline'), 'nearby', failed, 'ios').pill,
    'The local network didn’t start'
  )
  assert.equal(
    stateOf(net('offline'), 'nearby', heard, 'ios').pill,
    'The local network isn’t answering'
  )
})

test('every public status reads as before', () => {
  assert.equal(stateOf(net('offline'), 'public', null, 'ios').pill, 'The network isn’t answering')
  assert.equal(stateOf(net('open'), 'public', null, 'ios').pill, 'Open network')
  assert.equal(stateOf(net('good'), 'private', null, 'ios').pill, 'Direct connection')
  const limited = stateOf(net('limited', { reason: 'nat' }), 'public', null, 'ios')
  assert.equal(limited.line, 'Some people may not be able to reach you. Rooms still work.')
})

test('a test of the network speaks of the local network there', () => {
  const answered = { asked: 3, answered: 2 }
  const silent = { asked: 3, answered: 0 }
  const how = { testing: false, unanswered: false }
  assert.equal(testLineOf(answered, { ...how, local: true }), 'The local network answered.')
  assert.equal(testLineOf(silent, { ...how, local: true }), 'The local network didn’t answer.')
  assert.equal(
    testLineOf(null, { testing: false, unanswered: true, local: true }),
    'The local network didn’t answer.'
  )
  assert.equal(
    testLineOf(answered, { ...how, local: false }),
    'The network answered. You’re connected.'
  )
  assert.equal(
    testLineOf({ asked: 0, answered: 0 }, { ...how, local: true }),
    'Not on the network yet. Try again soon.'
  )
  assert.equal(
    testLineOf(answered, { testing: true, unanswered: false, local: true }),
    'Checking the network…'
  )
})

test('Advanced network says where the local network is and how many others it hears', () => {
  assert.equal(nearbyStripOf(null, 'android'), null, 'on the public network')
  assert.deepEqual(nearbyStripOf({ ...heard, nodes: 1 }, 'android'), {
    alert: false,
    title: 'On the local network · {host}',
    line: 'Looking for other devices on this network…'
  })
  assert.equal(nearbyStripOf({ ...heard, nodes: 2 }, 'android')?.line, '1 other device found')
  assert.equal(nearbyStripOf(heard, 'android')?.line, '{count} other devices found')
  assert.equal(nearbyStripOf({ ...heard, host: null }, 'android')?.title, 'On the local network')
})

test('Advanced network says why the local network doesn’t work', () => {
  assert.deepEqual(nearbyStripOf(failed, 'android'), {
    alert: true,
    title: 'The local network didn’t start',
    line: 'Restart Capy to try again.'
  })
  const strip = nearbyStripOf(blocked, 'android')
  assert.equal(strip?.alert, true)
  assert.equal(strip?.title, 'Capy can’t use the local network')
})
