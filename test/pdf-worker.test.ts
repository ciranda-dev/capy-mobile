// The phone's client for the PDF worklet (0.0.11, src/pdf/pdfWorker.ts), the desktop's
// pdf-worker.js: a worklet that is late (a hung document) or whose reader broke (a trap) is
// terminated, every request waiting on it fails, and the next one starts a fresh worklet; one
// that ends by itself takes its document with it. Run with `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPdfWorker, DEADLINE, STARTUP, LOST, type PdfDriver } from '../src/pdf/pdfWorker.ts'

function clock() {
  let now = 0
  let next = 1
  const timers = new Map<number, { fn: () => void; at: number }>()
  return {
    setTimeout(fn: () => void, ms: number) {
      const id = next++
      timers.set(id, { fn, at: now + ms })
      return id
    },
    clearTimeout(id: unknown) {
      timers.delete(id as number)
    },
    advance(ms: number) {
      now += ms
      for (const [id, timer] of [...timers]) {
        if (timer.at <= now) {
          timers.delete(id)
          timer.fn()
        }
      }
    }
  }
}

// A worklet that answers as `reply(msg)` says (null: never)
function driverOf(
  reply: (msg: any) => any,
  { hello = { available: true } as any, starts = true } = {}
) {
  const calls: string[] = []
  let say: ((text: string) => void) | null = null
  let end: (() => void) | null = null
  const driver: PdfDriver = {
    start(data, exit) {
      calls.push('start')
      if (!starts) return false
      say = data
      end = exit
      if (hello) queueMicrotask(() => data(JSON.stringify({ type: 'ready', ...hello })))
      return true
    },
    stop() {
      calls.push('stop')
    },
    write(text) {
      const msg = JSON.parse(text)
      calls.push(msg.type)
      const answer = reply(msg)
      if (answer) queueMicrotask(() => say!(JSON.stringify({ id: msg.id, ...answer })))
    }
  }
  return { driver, calls, say: (text: string) => say!(text), end: () => end!() }
}

const tick = () => new Promise((resolve) => setImmediate(resolve))

async function reasonOf(promise: Promise<unknown>) {
  try {
    await promise
    return null
  } catch (err: any) {
    return err.reason
  }
}

test('opens a PDF and draws its pages in one worklet, terminated when presenting stops', async () => {
  const w = driverOf((msg) =>
    msg.type === 'open'
      ? { type: 'opened', ok: true, name: 'Plan', pages: 3 }
      : { type: 'page', ok: true, page: msg.page, width: 10, height: 20, data: 'AAAA' }
  )
  const pdf = createPdfWorker({ driver: w.driver })
  assert.equal(DEADLINE, 5000)
  assert.deepEqual(await pdf.open('/a.pdf', 'Plan.pdf'), { name: 'Plan', pages: 3 })
  assert.deepEqual(await pdf.page(2), { width: 10, height: 20, data: 'AAAA' })
  assert.equal(pdf.running, true)
  pdf.close()
  pdf.close()
  assert.deepEqual(w.calls, ['start', 'open', 'page', 'stop'])
  assert.equal(pdf.running, false)
})

test('terminates a worklet that is late (a hung document) and starts a fresh one', async () => {
  const timers = clock()
  let hang = true
  const w = driverOf((msg) => {
    if (msg.type === 'open') return { type: 'opened', ok: true, name: 'Big', pages: 9 }
    return hang ? null : { type: 'page', ok: true, page: msg.page, width: 1, height: 1, data: 'A' }
  })
  const pdf = createPdfWorker({ driver: w.driver, timers })
  await pdf.open('/big.pdf')
  const one = reasonOf(pdf.page(1))
  const two = reasonOf(pdf.page(2))
  await tick()
  timers.advance(DEADLINE - 1)
  assert.equal(w.calls.includes('stop'), false, 'not before its deadline')
  timers.advance(1)
  assert.equal(await one, 'late')
  assert.equal(await two, 'late', 'every request on it fails')
  assert.ok(LOST.has('late'))
  assert.equal(w.calls.filter((call) => call === 'stop').length, 1, 'terminated')
  hang = false
  await pdf.open('/small.pdf')
  assert.ok(await pdf.page(1))
  assert.equal(w.calls.filter((call) => call === 'start').length, 2, 'a fresh worklet')
})

test('terminates one whose reader broke, and one that never said it was ready', async () => {
  const w = driverOf((msg) =>
    msg.type === 'open'
      ? { type: 'opened', ok: true, name: 'X', pages: 2 }
      : { type: 'page', ok: false, page: msg.page, reason: 'broken' }
  )
  const pdf = createPdfWorker({ driver: w.driver })
  await pdf.open('/x.pdf')
  assert.equal(await reasonOf(pdf.page(1)), 'broken')
  assert.equal(w.calls.at(-1), 'stop')

  const timers = clock()
  const mute = driverOf(() => null, { hello: null })
  const opening = reasonOf(createPdfWorker({ driver: mute.driver, timers }).open('/x.pdf'))
  await tick()
  timers.advance(DEADLINE)
  assert.equal(mute.calls.includes('stop'), false, 'a start has longer than a page')
  timers.advance(STARTUP - DEADLINE)
  assert.equal(await opening, 'late')
  assert.equal(mute.calls.at(-1), 'stop')
})

test("says the worklet's own reasons, and loses its document when it ends by itself", async () => {
  const w = driverOf((msg) => {
    if (msg.path === '/locked.pdf') return { type: 'opened', ok: false, reason: 'password' }
    if (msg.path === '/odd.pdf') return { type: 'opened', ok: false }
    if (msg.type === 'open') return { type: 'opened', ok: true, name: 'A', pages: 1 }
    return null
  })
  const pdf = createPdfWorker({ driver: w.driver })
  assert.equal(await reasonOf(pdf.open('/locked.pdf')), 'password')
  assert.equal(await reasonOf(pdf.open('/odd.pdf')), 'failed')
  await pdf.open('/a.pdf')
  const page = reasonOf(pdf.page(1))
  await tick()
  w.say('not json')
  w.say('null')
  w.say(JSON.stringify({ type: 'page', id: 999 }))
  w.end()
  assert.equal(await page, 'exited')
  assert.equal(pdf.running, false)
  assert.equal(w.calls.includes('stop'), false, 'nothing to terminate: it went')
})

test("says a phone that can't read PDFs", async () => {
  const none = driverOf(() => null, { hello: { available: false } })
  assert.equal(
    await reasonOf(createPdfWorker({ driver: none.driver }).open('/a.pdf')),
    'unavailable'
  )
  const nothing = driverOf(() => null, { starts: false })
  assert.equal(
    await reasonOf(createPdfWorker({ driver: nothing.driver }).open('/a.pdf')),
    'unavailable'
  )
})
