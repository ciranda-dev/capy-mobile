// Sheets and pickers one at a time (src/ui/present.ts; 0.0.2 items 11–13): a picker waits for every
// sheet to settle, opens once per tap, and gives its guard back however it ends, many times over.
// Run with `npm run test:unit` (Node's own test runner, the TypeScript stripped by Node).
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import {
  DOUBLE_TAP_MS,
  SETTLE_MS,
  isMoving,
  isPickInProgress,
  move,
  presentPicker,
  settle,
  whenSettled
} from '../src/ui/present.ts'

const tick = () => new Promise((resolve) => setImmediate(resolve))

// A picker the test answers by hand: resolve (a pick, Cancel, a swipe down), reject (an error) or
// never (a presentation iOS dropped)
function fakePicker() {
  const opened: { resolve: (v: string) => void; reject: (e: Error) => void }[] = []
  const open = () =>
    new Promise<string>((resolve, reject) => {
      opened.push({ resolve, reject })
    })
  return { opened, open }
}

test('nothing moving: a wait ends at once', async () => {
  assert.equal(isMoving(), false)
  await whenSettled()
})

test('a sheet opened and closed 50 times in a row leaves nothing waiting', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const id = Symbol('menu')
    for (let i = 0; i < 50; i++) {
      let ended = false
      move(id) // sliding in
      whenSettled().then(() => (ended = true))
      await tick()
      assert.equal(ended, false, `round ${i}: nothing opens over a sheet still sliding in`)
      settle(id) // onShow
      await tick()
      assert.equal(ended, true, `round ${i}: the wait ends once it is shown`)
      ended = false
      move(id) // sliding away
      whenSettled().then(() => (ended = true))
      await tick()
      assert.equal(ended, false, `round ${i}: nothing opens over a sheet still sliding away`)
      settle(id) // onDismiss
      await tick()
      assert.equal(ended, true, `round ${i}: the wait ends once it is gone`)
    }
    assert.equal(isMoving(), false)
  } finally {
    mock.timers.reset()
  }
})

test('a picker asked for while the menu slides away opens only once it is gone', async () => {
  const menu = Symbol('menu')
  const picker = fakePicker()
  move(menu)
  const result = presentPicker(picker.open)
  await tick()
  assert.equal(picker.opened.length, 0, 'not while the menu is still on the screen')
  settle(menu)
  await tick()
  assert.equal(picker.opened.length, 1)
  picker.opened[0].resolve('a file')
  assert.deepEqual(await result, { ran: true, value: 'a file' })
})

test('one picker per tap: a second tap on the way to the first is the same ask', async () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  try {
    const picker = fakePicker()
    const first = presentPicker(picker.open)
    mock.timers.tick(200)
    const second = await presentPicker(picker.open)
    assert.deepEqual(second, { ran: false })
    await tick()
    assert.equal(picker.opened.length, 1)
    picker.opened[0].resolve('one')
    assert.deepEqual(await first, { ran: true, value: 'one' })
  } finally {
    mock.timers.reset()
  }
})

test('the guard comes back every time: a pick, Cancel, a swipe down, an error, 40 times', async () => {
  mock.timers.enable({ apis: ['Date'], now: 2_000_000 })
  try {
    const picker = fakePicker()
    for (let i = 0; i < 40; i++) {
      mock.timers.tick(DOUBLE_TAP_MS + 1)
      const result = presentPicker(picker.open)
      await tick()
      assert.equal(picker.opened.length, i + 1, `pick ${i + 1} opened`)
      const now = picker.opened[i]
      if (i % 4 === 3) {
        now.reject(new Error('Different document picking in progress'))
        await assert.rejects(result, /picking in progress/)
      } else {
        now.resolve(i % 4 === 0 ? 'picked' : 'canceled')
        assert.equal((await result).ran, true)
      }
      // the next tap right after the picker closed opens at once (no double tap left over)
      const next = presentPicker(picker.open)
      await tick()
      assert.equal(picker.opened.length, i + 2, `the tap after pick ${i + 1} opened too`)
      picker.opened[i + 1].resolve('canceled')
      await next
      picker.opened.splice(i + 1, 1)
    }
  } finally {
    mock.timers.reset()
  }
})

test('a picker iOS dropped (its promise never settles) blocks nothing: the next tap opens one', async () => {
  mock.timers.enable({ apis: ['Date'], now: 3_000_000 })
  try {
    const picker = fakePicker()
    const lost = presentPicker(picker.open) // never answered
    await tick()
    mock.timers.tick(DOUBLE_TAP_MS + 1) // a tap that reached Capy: nothing covers it
    const again = presentPicker(picker.open)
    await tick()
    assert.equal(picker.opened.length, 2)
    picker.opened[1].resolve('found')
    assert.deepEqual(await again, { ran: true, value: 'found' })
    picker.opened[0].resolve('late') // what the lost one says later goes nowhere
    assert.deepEqual(await lost, { ran: false })
  } finally {
    mock.timers.reset()
  }
})

test('a sheet whose callback never comes is let go, so nothing waits for ever', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const sheet = Symbol('sheet')
    let late = false
    let ended = false
    move(sheet, () => (late = true))
    whenSettled().then(() => (ended = true))
    mock.timers.tick(SETTLE_MS - 1)
    await tick()
    assert.equal(ended, false)
    mock.timers.tick(1)
    await tick()
    assert.equal(ended, true)
    assert.equal(late, true)
    assert.equal(isMoving(), false)
  } finally {
    mock.timers.reset()
  }
})

test('expo-document-picker’s refusal is told apart from other errors', () => {
  assert.equal(
    isPickInProgress(
      new Error(
        "Calling the 'getDocumentAsync' function has failed\n→ Caused by: Different document picking in progress. Await other document picking first"
      )
    ),
    true
  )
  assert.equal(isPickInProgress(new Error('Camera not available on simulator')), false)
})
