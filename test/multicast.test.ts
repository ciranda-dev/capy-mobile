import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const calls: string[] = []
let broken = false
const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
mock.module(src('worker/native'), {
  exports: {
    multicastLock: {
      hold: () => {
        if (broken) throw new Error('no Wi-Fi')
        calls.push('hold')
      },
      release: () => calls.push('release')
    }
  }
})

const { endSearch, followApp, followSearch, holdIfSearching, multicast } =
  await import('../src/worker/multicast.ts')

const heard = { type: 'nearby', host: '192.168.1.20', nodes: 1, blocked: false, failed: false }
const said = (message: { type: string; [key: string]: unknown }) => {
  calls.length = 0
  followSearch(message)
  return calls.join()
}
const fresh = () => {
  said({ type: 'resumed' })
  said({ type: 'nearby' })
}

test('an Android build with the lock module holds it from the start, until the worker says', () => {
  assert.equal(multicast, true)
  holdIfSearching()
  assert.deepEqual(calls, ['hold'], 'the worker may search before its first message')
  assert.equal(said({ type: 'nearby' }), 'release', 'it doesn’t')
})

test('the lock is held while the worker searches the local network and let go after', () => {
  fresh()
  assert.equal(said(heard), 'hold')
  assert.equal(said({ ...heard, nodes: 3, blocked: true }), 'hold', 'still searching')
  assert.equal(said({ type: 'nearby' }), 'release', 'back on the public network')
  assert.equal(said({ ...heard, nodes: 0, failed: true }), 'release', 'the search didn’t start')
  said(heard)
  assert.equal(said({ type: 'worker-failed' }), 'release', 'the worker failed')
  said(heard)
  calls.length = 0
  endSearch()
  assert.equal(calls.join(), 'release', 'its pipe closed')
  followApp('active')
  assert.equal(calls.join(), 'release,release', 'and coming to the front doesn’t take it again')
})

test('a suspended worker lets the lock go and takes it back on resume, if it still searches', () => {
  fresh()
  said(heard)
  assert.equal(said({ type: 'suspended' }), 'release')
  assert.equal(said({ type: 'resumed' }), 'hold')
  said({ type: 'nearby' })
  said({ type: 'suspended' })
  assert.equal(said({ type: 'resumed' }), 'release')
})

test('a suspended worker that starts searching takes the lock only on resume', () => {
  fresh()
  said({ type: 'suspended' })
  assert.equal(said(heard), 'release')
  assert.equal(said({ type: 'resumed' }), 'hold')
})

test('Capy coming to the front takes the lock back before the worker says it resumed', () => {
  fresh()
  said(heard)
  said({ type: 'suspended' })
  calls.length = 0
  followApp('background')
  assert.equal(calls.join(), '', 'leaving is the worker’s to say')
  followApp('active')
  assert.equal(calls.join(), 'hold')
})

test('other messages leave the lock as it is', () => {
  fresh()
  assert.equal(said({ type: 'network', status: 'nearby' }), '')
  assert.equal(said({ type: 'rooms' }), '')
})

test('a lock that fails is said, and never stops the app', (t) => {
  fresh()
  const error = t.mock.method(console, 'error', () => {})
  broken = true
  assert.doesNotThrow(() => said(heard))
  assert.doesNotThrow(() => followApp('active'))
  broken = false
  assert.equal(error.mock.callCount(), 2)
  assert.equal(said(heard), 'hold')
})
