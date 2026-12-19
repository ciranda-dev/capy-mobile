import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCameraWatch } from '../src/media/rules.ts'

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
  const watch = createCameraWatch()
  watch.begin(0)
  const said = run(watch, { from: 0, to: 60000, giving: () => true })
  assert.deepEqual(said, [])
  assert.equal(watch.state, null)
})

test('a capture that stops is started again once, and comes back', () => {
  const watch = createCameraWatch()
  watch.begin(0)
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
  watch.begin(8000)
  assert.equal(watch.state, null)
  assert.equal(watch.tick(10000), null)
})
