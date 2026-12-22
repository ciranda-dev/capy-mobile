import test from 'node:test'
import assert from 'node:assert/strict'
import { VOICE, nextSpeed, speedOf, voiceFits, voicesOf, wavOf } from '../src/ai/voices.ts'

test('should step through the speeds and start over', () => {
  assert.equal(speedOf(1.5), 1.5)
  assert.equal(speedOf(3), 1)
  assert.equal(speedOf('2'), 1)
  assert.equal(nextSpeed(1), 1.25)
  assert.equal(nextSpeed(2), 0.75)
  assert.equal(nextSpeed(undefined), 1.25)
})

test('should keep a voice for each of the app languages', () => {
  assert.deepEqual(voicesOf({ pt: 'M1', ar: 'X9', fr: 'F2' }), {
    en: 'F1',
    pt: 'M1',
    es: 'F1',
    ar: 'F1'
  })
  assert.deepEqual(voicesOf(null), { en: 'F1', pt: 'F1', es: 'F1', ar: 'F1' })
})

test('should offer the voice only within the phone’s budget', () => {
  assert.equal(voiceFits(null), 'unknown')
  assert.equal(voiceFits(VOICE.floor), 'fits')
  assert.equal(voiceFits(VOICE.floor - 1), 'heavy')
  assert.equal(voiceFits(0), 'heavy', 'no room at all')
})

test('should wrap 16-bit mono samples in a WAV header', () => {
  const wav = wavOf(new Uint8Array([1, 0, 255, 255]), 44100)
  const view = new DataView(wav.buffer)
  const text = (at: number) => String.fromCharCode(...wav.subarray(at, at + 4))
  assert.equal(wav.length, 48)
  assert.equal(text(0), 'RIFF')
  assert.equal(view.getUint32(4, true), 40)
  assert.equal(text(8), 'WAVE')
  assert.equal(view.getUint16(22, true), 1)
  assert.equal(view.getUint32(24, true), 44100)
  assert.equal(view.getUint32(28, true), 88200)
  assert.equal(text(36), 'data')
  assert.equal(view.getUint32(40, true), 4)
  assert.deepEqual([...wav.subarray(44)], [1, 0, 255, 255])
})
