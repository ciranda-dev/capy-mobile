// Capy leaving the screen with something on its way (src/worker/linger.ts, 0.0.3): the worklets'
// suspension waits while something is busy, within the platform's time, and gives that time back.
// Run with `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CHECK_MS,
  KEPT_WORKLET,
  SETTLE_MS,
  busy,
  createLinger,
  lingerWhile,
  suspends
} from '../src/worker/linger.ts'

// A clock and timers of our own
function rig({ task = 7 as number | null, most = 25000 } = {}) {
  let now = 0
  let timers: { at: number; fn: () => void; id: number }[] = []
  let nextId = 0
  const log: string[] = []
  let work = false
  const linger = createLinger({
    busy: () => work,
    away: (on) => log.push(on ? 'away' : 'back'),
    begin: () => {
      log.push('begin')
      return Promise.resolve(task)
    },
    end: (id) => log.push('end ' + id),
    most,
    now: () => now,
    later: (fn, ms) => {
      const timer = { at: now + ms, fn, id: ++nextId }
      timers.push(timer)
      return timer as any
    },
    cancel: (timer: any) => {
      timers = timers.filter((other) => other !== timer)
    }
  })
  return {
    linger,
    log,
    setBusy: (on: boolean) => (work = on),
    async run(ms: number) {
      await Promise.resolve()
      const until = now + ms
      for (;;) {
        timers.sort((a, b) => a.at - b.at)
        const next = timers[0]
        if (!next || next.at > until) break
        timers.shift()
        now = next.at
        next.fn()
        await Promise.resolve()
      }
      now = until
    }
  }
}

test('nothing on its way: the worklets suspend at once, as before', () => {
  const r = rig()
  r.linger.change('inactive')
  r.linger.change('background')
  assert.deepEqual(r.log, ['away'])
  assert.equal(r.linger.state, 'away')
  r.linger.change('active')
  assert.deepEqual(r.log, ['away', 'back'])
})

test('a send on its way: Capy goes on until it is done, then suspends and gives the time back', async () => {
  const r = rig()
  r.setBusy(true)
  r.linger.change('background')
  await r.run(5 * CHECK_MS)
  assert.deepEqual(r.log, ['begin'])
  assert.equal(r.linger.state, 'lingering')
  r.setBusy(false)
  await r.run(CHECK_MS)
  assert.deepEqual(r.log, ['begin', 'away'])
  await r.run(SETTLE_MS)
  assert.deepEqual(r.log, ['begin', 'away', 'end 7'])
  r.linger.change('active')
  assert.deepEqual(r.log, ['begin', 'away', 'end 7', 'back'])
})

test('never longer than the platform allows', async () => {
  const r = rig({ most: 10 * CHECK_MS })
  r.setBusy(true)
  r.linger.change('background')
  await r.run(9 * CHECK_MS)
  assert.equal(r.linger.state, 'lingering')
  await r.run(2 * CHECK_MS)
  assert.equal(r.linger.state, 'away')
  await r.run(SETTLE_MS)
  assert.deepEqual(r.log, ['begin', 'away', 'end 7'])
})

test('back in front while lingering: the time is given back and the worklets go on', async () => {
  const r = rig()
  r.setBusy(true)
  r.linger.change('background')
  await r.run(2 * CHECK_MS)
  r.linger.change('active')
  assert.deepEqual(r.log, ['begin', 'end 7', 'back'])
  await r.run(30 * CHECK_MS)
  assert.deepEqual(r.log, ['begin', 'end 7', 'back'])
})

test('no time to be had (a build without the task): suspended at once', async () => {
  const r = rig({ task: null })
  r.setBusy(true)
  r.linger.change('background')
  await r.run(0)
  assert.deepEqual(r.log, ['begin', 'away'])
})

test('the platform takes its time back: suspended, and its task is not ended twice', async () => {
  const r = rig()
  r.setBusy(true)
  r.linger.change('background')
  await r.run(CHECK_MS)
  r.linger.expired(3) // someone else's
  assert.equal(r.linger.state, 'lingering')
  r.linger.expired(7)
  assert.equal(r.linger.state, 'away')
  await r.run(SETTLE_MS)
  assert.deepEqual(r.log, ['begin', 'away'])
  r.linger.change('active')
  assert.deepEqual(r.log, ['begin', 'away', 'back'])
})

test('back in front before the platform answered: its task is ended once it comes', async () => {
  const r = rig()
  r.setBusy(true)
  r.linger.change('background')
  r.linger.change('active')
  await r.run(0)
  assert.deepEqual(r.log, ['begin', 'back', 'end 7'])
  assert.equal(r.linger.state, 'front')
})

test('what is busy is any registered check; one that throws is not', () => {
  assert.equal(busy(), false)
  const off = lingerWhile(() => {
    throw new Error('broken')
  })
  assert.equal(busy(), false)
  let on = true
  const off2 = lingerWhile(() => on)
  assert.equal(busy(), true)
  on = false
  assert.equal(busy(), false)
  off()
  off2()
})

test('no timers (Android in the background): a poke ends it once nothing is on its way', async () => {
  const r = rig({ task: 0, most: 180000 })
  r.setBusy(true)
  r.linger.change('background')
  await r.run(0)
  r.linger.poke()
  assert.equal(r.linger.state, 'lingering')
  r.setBusy(false)
  r.linger.poke()
  assert.equal(r.linger.state, 'away')
  assert.deepEqual(r.log, ['begin', 'away'])
})

test('a poke before the platform answered, or in front, does nothing', () => {
  const r = rig()
  r.linger.poke()
  assert.equal(r.linger.state, 'front')
  r.setBusy(true)
  r.linger.change('background')
  r.setBusy(false)
  r.linger.poke() // begin() hasn't answered yet
  assert.equal(r.linger.state, 'lingering')
})

// Android's Stay connected in the background (0.0.4 item 17): its service kept the process alive
// while the worker was suspended all the same, so no message came. The worker it keeps runs; the
// others suspend as before, and nothing is kept in front or without the service
test('stay connected keeps the worker running with Capy away, and only the worker', () => {
  assert.equal(KEPT_WORKLET, 'worker') // src/worker/bus.ts: createWorklet('worker')
  assert.equal(suspends('worker', true, true), false)
  assert.equal(suspends('worker', true, false), true)
  assert.equal(suspends('capy-media', true, true), true)
  assert.equal(suspends('ai', true, true), true)
  for (const id of ['worker', 'capy-media', 'ai']) {
    assert.equal(suspends(id, false, true), false)
    assert.equal(suspends(id, false, false), false)
  }
})
