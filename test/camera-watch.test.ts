// Your camera in a call, watched (0.0.4 item 7; src/media/rules.ts createCameraWatch, driven by
// src/media/call.ts each second and on each frame): the camera on and no frame for 3 s with Capy
// in front is started again once, then said not to be sending; any frame clears it.
// Run with `npm run test:unit` (Node's own test runner, the TypeScript stripped by Node).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCameraWatch } from '../src/media/rules.ts'

// A call's seconds: frames at `fps` while `giving(now)` says the camera gives them, the watch
// ticked each second; what it said, in order
function run(
  watch: ReturnType<typeof createCameraWatch>,
  {
    from,
    to,
    fps = 20,
    giving
  }: { from: number; to: number; fps?: number; giving: (now: number) => boolean }
) {
  const said: string[] = []
  for (let now = from; now <= to; now += 1000 / fps) {
    if (giving(now) && watch.frame(now)) said.push('cleared@' + Math.round(now))
    if (Math.round(now) % 1000 === 0) {
      const action = watch.tick(Math.round(now))
      if (action) said.push(action + '@' + Math.round(now))
    }
  }
  return said
}

test('the call panel opening and closing over a camera that keeps giving frames changes nothing', () => {
  // the maintainer's path: camera on, the panel opens (your tile is drawn again, smaller), closes
  // (drawn again): the capture never stopped, so the watch never speaks
  const watch = createCameraWatch()
  watch.begin(0)
  const said = run(watch, { from: 0, to: 60000, giving: () => true })
  assert.deepEqual(said, [])
  assert.equal(watch.state, null)
})

test('a capture that stops is started again once, and comes back', () => {
  const watch = createCameraWatch()
  watch.begin(0)
  // frames until 10 s, none from then until the restart brings them back at 15 s
  const said = run(watch, { from: 0, to: 30000, giving: (now) => now < 10000 || now >= 15000 })
  assert.deepEqual(said, ['restart@13000', 'cleared@15000'])
  assert.equal(watch.state, null)
})

test('a restart that brings nothing back says the camera is not sending, until a frame comes', () => {
  const watch = createCameraWatch()
  watch.begin(0)
  const said = run(watch, { from: 0, to: 40000, giving: (now) => now < 5000 || now >= 30000 })
  assert.deepEqual(said, ['restart@8000', 'stalled@11000', 'cleared@30000'])
})

test('a camera that stops again soon after a restart is said at once, with no restart loop', () => {
  const watch = createCameraWatch()
  watch.begin(0)
  const stops = (now: number) => (now >= 5000 && now < 9000) || (now >= 20000 && now < 26000)
  const said = run(watch, { from: 0, to: 30000, giving: (now) => !stops(now) })
  assert.deepEqual(said, ['restart@8000', 'cleared@9000', 'stalled@23000', 'cleared@26000'])
})

test('a camera that never gave a frame after it went on is restarted 3 s later', () => {
  const watch = createCameraWatch()
  watch.begin(1000)
  assert.equal(watch.tick(2000), null)
  assert.equal(watch.tick(4000), 'restart')
  assert.equal(watch.state, 'restarting')
  assert.equal(watch.tick(5000), null)
  assert.equal(watch.tick(7000), 'stalled')
  // turned off and on (or Capy back in front): it starts over, with 3 s to give a frame
  watch.begin(8000)
  assert.equal(watch.state, null)
  assert.equal(watch.tick(10000), null)
})
