import { test } from 'node:test'
import assert from 'node:assert/strict'
import { concealed } from '../src/media/worklet/levels.js'

const rms = (pcm: Int16Array) => Math.sqrt(pcm.reduce((sum, x) => sum + x * x, 0) / pcm.length)

test('a lost voice frame is played from the one before it, joined and fading, not as silence', () => {
  const before = Int16Array.from({ length: 960 }, (_, i) => Math.round(16000 * Math.sin(i / 20)))
  const lost = concealed(before, 0, 1)
  assert.equal(lost[0], before[959], 'it starts where the last one ended: no click')
  assert.ok(rms(lost) > 0.5 * rms(before), 'and it is heard, not silence')
  assert.ok(Math.abs(lost[959]) < 100, 'down to nothing by the next frame')
  const [first, second] = [concealed(before, 0, 2), concealed(before, 1, 2)]
  assert.ok(Math.abs(second[0] - first[959]) < 100, 'a second lost frame goes on from the first')
  assert.ok(rms(second) < rms(first), 'quieter still')
})
