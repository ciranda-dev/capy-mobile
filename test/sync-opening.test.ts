import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const listeners: ((message: any) => void)[] = []
let answer: any = null
let now = 0
let peers = 1

mock.module(src('worker/bus'), {
  exports: {
    on: (fn: any) => listeners.push(fn),
    request: () => (answer ? Promise.resolve(answer) : Promise.reject(new Error('no answer')))
  }
})
mock.module(src('store/rooms'), { exports: { onEvent: () => {}, peersOnline: () => peers } })
mock.method(performance, 'now', () => now)
mock.timers.enable({ apis: ['setTimeout'] })

const sync = await import('../src/store/sync.ts')
const { catchingLine } = await import('../src/screens/rooms/lib/catchingLine.ts')
sync.init()

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}
async function run(ms: number) {
  for (let t = 0; t < ms; t += 500) {
    now += 500
    mock.timers.tick(500)
    await flush()
  }
}

test('a room that never finishes opening lets the list go after a minute, one that opens goes at once', async () => {
  answer = { type: 'sync', connections: 2, holders: 0, opening: 1, applied: 10 }
  for (const fn of listeners) fn({ type: 'rooms', rooms: [] })
  await run(1000)
  assert.equal(sync.snapshot().catching, true)
  assert.equal(sync.snapshot().opening, 1)
  assert.deepEqual(catchingLine(sync.snapshot()), ['Opening 1 room…'])
  await run(30 * 1000)
  assert.equal(sync.snapshot().catching, true, 'still opening after 30 s')
  await run(31 * 1000)
  assert.equal(sync.snapshot().catching, false, 'no progress for a minute: the strip ends')

  answer = { type: 'sync', connections: 2, holders: 0, opening: 3, applied: 10 }
  for (const fn of listeners) fn({ type: 'resumed' })
  await run(20 * 1000)
  answer = { ...answer, opening: 2 }
  await run(50 * 1000)
  assert.equal(sync.snapshot().catching, true, 'one opened: the minute starts again')
  assert.deepEqual(catchingLine(sync.snapshot()), ['Opening {count} rooms…', { count: 2 }])
  answer = { ...answer, opening: 0 }
  await run(5 * 1000)
  assert.equal(sync.snapshot().catching, false, 'all open and quiet: done')
})

test('a minute with a room still opening ends the strip even when the worker stops answering', async () => {
  peers = 0
  answer = { type: 'sync', connections: 0, holders: 0, opening: 1, applied: 0 }
  for (const fn of listeners) fn({ type: 'resumed' })
  await run(2000)
  answer = null
  await run(30 * 1000)
  assert.equal(sync.snapshot().catching, true)
  await run(31 * 1000)
  assert.equal(sync.snapshot().catching, false)
})

test('other rooms getting blocks do not keep the strip of one that never opens', async () => {
  peers = 1
  answer = { type: 'sync', connections: 2, holders: 0, opening: 1, applied: 1 }
  for (const fn of listeners) fn({ type: 'resumed' })
  for (let i = 0; i < 70; i++) {
    answer = { ...answer, applied: answer.applied + 1 }
    await run(1000)
  }
  assert.equal(sync.snapshot().catching, false, 'the stuck room still ends it after a minute')
})
