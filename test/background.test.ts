// The background effect's setting and its fail-closed check (src/media/background-rules.ts;
// design-1.0.20 background-effects.md): the desktop's shape, the engine's four modes, and no raw
// camera frame encoded once an effect is picked. Run with `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_PICK,
  frameAllowed,
  labelOf,
  moduleModeOf,
  pickOf
} from '../src/media/background-rules.ts'

function frame(processed: boolean) {
  const bytes = new Uint8Array(16 + 8)
  bytes[10] = processed ? 1 : 0
  return bytes
}

test('the setting reads as the desktop keeps it, Off by default', () => {
  assert.deepEqual(pickOf(undefined), DEFAULT_PICK)
  assert.deepEqual(pickOf({ mode: 'blur', strength: 'strong', image: 'dusk' }), {
    mode: 'blur',
    strength: 'strong',
    image: 'dusk'
  })
  assert.equal(pickOf({ mode: 'image', image: 'own:lq3x-9ab' }).image, 'own:lq3x-9ab')
  assert.equal(pickOf({ mode: 'image', image: 'own:../../x' }).image, 'mist')
  assert.equal(pickOf({ mode: 'image', image: 'https://example.com/x.jpg' }).image, 'mist')
  assert.equal(pickOf({ mode: 'light' }).mode, 'off')
})

test('the engine gets one of four modes', () => {
  assert.equal(moduleModeOf(pickOf({ mode: 'off', strength: 'strong' })), 'off')
  assert.equal(moduleModeOf(pickOf({ mode: 'blur' })), 'light')
  assert.equal(moduleModeOf(pickOf({ mode: 'blur', strength: 'strong' })), 'strong')
  assert.equal(moduleModeOf(pickOf({ mode: 'image', image: 'lamp' })), 'image')
  assert.equal(labelOf(pickOf({ mode: 'blur', strength: 'strong' })), 'Strong blur')
  assert.equal(labelOf(pickOf({ mode: 'image' })), 'Picture')
  assert.equal(labelOf(DEFAULT_PICK), 'Off')
})

test('no raw frame is encoded once an effect is picked, even before the engine heard of it', () => {
  assert.equal(frameAllowed('off', 'off', frame(false)), true)
  // the tap: picked, the engine not told yet
  assert.equal(frameAllowed('light', 'off', frame(false)), false)
  assert.equal(frameAllowed('light', 'off', frame(true)), true)
  // on
  assert.equal(frameAllowed('image', 'image', frame(false)), false)
  assert.equal(frameAllowed('strong', 'strong', frame(true)), true)
  // back to Off: the engine still draws until it's told, and a raw frame waits for that
  assert.equal(frameAllowed('off', 'strong', frame(false)), false)
  assert.equal(frameAllowed('off', 'strong', frame(true)), true)
  // a frame too short to carry the header never goes while an effect is on
  assert.equal(frameAllowed('light', 'light', new Uint8Array(4)), false)
})
