// A log out holds the app until the worker answers (src/lib/leaving.ts; NEXT-ROUND-MOBILE-0.0.4 item
// 13, the desktop's 1.0.17 leaving.js): the confirm is busy at once, the cover comes a moment later,
// a second tap does nothing, a failure becomes a card with Back to Capy and Try again, and it lifts
// once nobody is signed in. Run with `npm run test:unit` (Node's own test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLeaving, LATER, SLOW_MS, type Leaving } from '../src/lib/leaving.ts'

function make() {
  const sent: boolean[] = []
  const seen: (Leaving | null)[] = []
  const ends: boolean[] = []
  const timers: { fn: () => void; ms: number; cleared: boolean }[] = []
  const leaving = createLeaving({
    send: (erase) => sent.push(erase),
    onChange: (state, ended) => {
      seen.push(state)
      if (ended) ends.push(ended.ok)
    },
    setTimer: (fn, ms) => {
      const timer = { fn, ms, cleared: false }
      timers.push(timer)
      return timer as any
    },
    clearTimer: (timer: any) => {
      timer.cleared = true
    }
  })
  // runs the timers set for `ms` that weren't cleared
  const run = (ms: number) => {
    for (const timer of timers) if (timer.ms === ms && !timer.cleared) timer.fn()
  }
  return { leaving, sent, seen, ends, timers, run }
}

test('the tap: busy at once, the worker asked once, the cover a moment later', () => {
  const { leaving, sent, run } = make()
  assert.equal(leaving.leave('erase'), true)
  assert.equal(leaving.current()?.phase, 'busy')
  assert.deepEqual(sent, [true], 'Log out and erase asks for an erase')
  assert.equal(leaving.leave('erase'), false, 'a second tap does nothing')
  assert.deepEqual(sent, [true])
  run(LATER)
  assert.equal(leaving.current()?.phase, 'covered')
  assert.equal(leaving.current()?.slow, false)
  run(SLOW_MS)
  assert.equal(leaving.current()?.slow, true, 'its line says it takes longer than usual')
})

test('a plain log out keeps the rooms: no erase is asked', () => {
  const { leaving, sent } = make()
  leaving.leave('logout')
  assert.deepEqual(sent, [false])
  const other = make()
  other.leaving.leave('leave')
  assert.deepEqual(other.sent, [true], 'a linked phone’s log out erases')
})

test('nobody signed in any more: it lifts, and says it went', () => {
  const { leaving, seen, ends, run } = make()
  leaving.leave('logout')
  leaving.done()
  assert.equal(leaving.current(), null)
  assert.deepEqual(ends, [true])
  run(LATER)
  assert.equal(leaving.current(), null, 'a cover that comes after it went never shows')
  assert.equal(seen.at(-1), null)
  leaving.done()
  assert.deepEqual(ends, [true], 'once')
})

test('the worker’s error: a card with its words; Try again asks again, Back to Capy ends it', () => {
  const { leaving, sent, ends, run } = make()
  leaving.leave('erase')
  run(LATER)
  leaving.failed('The store is busy')
  assert.equal(leaving.current()?.phase, 'failed')
  assert.equal(leaving.current()?.message, 'The store is busy')
  run(SLOW_MS)
  assert.equal(leaving.current()?.slow, false, 'a failed one is never “taking longer”')
  leaving.again()
  assert.equal(leaving.current()?.phase, 'covered')
  assert.deepEqual(sent, [true, true])
  leaving.failed(42)
  assert.equal(leaving.current()?.message, null, 'what isn’t a sentence says the usual one')
  leaving.back()
  assert.equal(leaving.current(), null)
  assert.deepEqual(ends, [false])
  leaving.again()
  leaving.failed('late')
  assert.equal(leaving.current(), null, 'nothing under way: nothing to fail or try')
})

test('Try again only from the card', () => {
  const { leaving, sent } = make()
  leaving.leave('logout')
  leaving.again()
  assert.deepEqual(sent, [false], 'not while it runs')
  leaving.back()
  leaving.back()
  assert.equal(leaving.current(), null)
})
