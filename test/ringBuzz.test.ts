// A ringing call's vibration (src/screens/call/lib/ringBuzz.ts), on a clock of its own: iOS buzzes
// at 0 and 600 ms of every 2.4 s, from the first moment, until stop; Android hands one repeating
// waveform of 2.4 s to the system and cancels it; a stop leaves no buzz behind. The simulator can't
// vibrate, so this is where iOS's timing is checked. Run with `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ANDROID_PATTERN,
  BUZZ_CYCLE,
  IOS_TAPS,
  createBuzzer,
  phoneLetsBuzz
} from '../src/screens/call/lib/ringBuzz.ts'

function fake(os: string) {
  let now = 0
  let next = 1
  const timers = new Map<number, { at: number; run: () => void }>()
  const calls: { at: number; what: string; pattern?: number[]; repeat?: boolean }[] = []
  const buzzer = createBuzzer({
    os,
    vibrate: (pattern, repeat) => calls.push({ at: now, what: 'vibrate', pattern, repeat }),
    cancel: () => calls.push({ at: now, what: 'cancel' }),
    setTimeout: (run, ms) => {
      const id = next++
      timers.set(id, { at: now + ms, run })
      return id
    },
    clearTimeout: (id) => timers.delete(id as number)
  })
  // moves the clock to `to`, running each timer due on the way, in order
  const advance = (to: number) => {
    for (;;) {
      let due: [number, { at: number; run: () => void }] | null = null
      for (const entry of timers) {
        if (entry[1].at <= to && (!due || entry[1].at < due[1].at)) due = entry
      }
      if (!due) break
      timers.delete(due[0])
      now = due[1].at
      due[1].run()
    }
    now = to
  }
  return { buzzer, calls, advance, timers }
}

test('the cycle is the ringtone loop, and Android’s pattern fills it exactly', () => {
  assert.equal(BUZZ_CYCLE, 2400)
  assert.equal(
    ANDROID_PATTERN.reduce((a, b) => a + b, 0),
    BUZZ_CYCLE
  )
  assert.equal(ANDROID_PATTERN[0], 0) // the first buzz at once
  // iOS's buzz lasts about 400 ms: the second starts after the first is over, inside the cycle
  assert.deepEqual(IOS_TAPS, [0, 600])
  assert.ok(IOS_TAPS[1] - IOS_TAPS[0] > 400)
  assert.ok(IOS_TAPS[IOS_TAPS.length - 1] + 400 < BUZZ_CYCLE)
})

test('iOS: a double buzz at 0 and 600 ms of every 2.4 s, the first at once', () => {
  const { buzzer, calls, advance } = fake('ios')
  buzzer.start()
  assert.deepEqual(
    calls.map((call) => call.at),
    [0]
  )
  advance(7200)
  const taps = calls.filter((call) => call.what === 'vibrate').map((call) => call.at)
  assert.deepEqual(taps, [0, 600, 2400, 3000, 4800, 5400, 7200])
  // vibrate() alone: iOS ignores durations
  assert.ok(calls.every((call) => call.pattern === undefined))
  assert.equal(buzzer.running(), true)
})

test('iOS: stop ends it at once, with nothing left on the clock', () => {
  const { buzzer, calls, advance, timers } = fake('ios')
  buzzer.start()
  advance(2500) // just after the second cycle's first buzz
  buzzer.stop()
  assert.equal(timers.size, 0)
  const before = calls.length
  advance(60000)
  assert.equal(calls.length, before)
  assert.equal(calls[calls.length - 1].what, 'cancel')
  assert.equal(buzzer.running(), false)
})

test('iOS: 30 s of ringing is 26 buzzes, then none after the stop', () => {
  const { buzzer, calls, advance } = fake('ios')
  buzzer.start()
  advance(29999)
  buzzer.stop()
  advance(40000)
  // cycles start at 0, 2.4 … 28.8 s (13 of them), two buzzes each
  assert.equal(calls.filter((call) => call.what === 'vibrate').length, 26)
})

test('Android: one repeating waveform, cancelled on stop, no timers', () => {
  const { buzzer, calls, advance, timers } = fake('android')
  buzzer.start()
  assert.deepEqual(calls, [{ at: 0, what: 'vibrate', pattern: ANDROID_PATTERN, repeat: true }])
  assert.equal(timers.size, 0)
  advance(10000)
  assert.equal(calls.length, 1) // the system repeats it, nothing more from here
  buzzer.stop()
  assert.deepEqual(calls[1], { at: 10000, what: 'cancel' })
})

test('start and stop twice do nothing more, and it starts again after a stop', () => {
  const { buzzer, calls, advance } = fake('android')
  buzzer.start()
  buzzer.start()
  assert.equal(calls.length, 1)
  buzzer.stop()
  buzzer.stop()
  assert.equal(calls.length, 2)
  buzzer.stop()
  advance(1000)
  buzzer.start()
  assert.equal(calls.length, 3)
  assert.equal(calls[2].what, 'vibrate')
})

test('a stop that never started cancels nothing', () => {
  const { buzzer, calls } = fake('ios')
  buzzer.stop()
  assert.equal(calls.length, 0)
})

test('the phone’s Silent mode and Do Not Disturb keep it still (as the ringer reads them)', () => {
  assert.equal(phoneLetsBuzz('dnd'), false)
  assert.equal(phoneLetsBuzz('silent'), false)
  assert.equal(phoneLetsBuzz('vibrate'), true)
  assert.equal(phoneLetsBuzz('volume'), true)
  assert.equal(phoneLetsBuzz('ring'), true)
  assert.equal(phoneLetsBuzz('none'), true) // no native ringer: nothing said, it buzzes
  assert.equal(phoneLetsBuzz(undefined), true)
})
