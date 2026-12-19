import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  LANGUAGES,
  MIN_VOICED_MS,
  QUIET_DB,
  RATE,
  isSpeech,
  loudestDb,
  whisperLanguage
} from '../src/ai/speech.ts'

function tone(ms: number, amplitude: number) {
  const pieces: Int16Array[] = []
  const per = RATE / 50
  for (let at = 0; at < (ms / 1000) * RATE; at += per) {
    const piece = new Int16Array(per)
    for (let i = 0; i < per; i++) {
      piece[i] = Math.round(amplitude * 32767 * Math.sin((2 * Math.PI * 200 * (at + i)) / RATE))
    }
    pieces.push(piece)
  }
  return pieces
}

test('loudness is the loudest tenth of a second, in dBFS', () => {
  assert.equal(loudestDb([]), -Infinity)
  assert.equal(loudestDb(tone(500, 0)), -Infinity)
  assert.ok(Math.abs(loudestDb(tone(500, 1)) + 3) < 0.2)
  assert.ok(Math.abs(loudestDb(tone(500, 0.1)) + 23) < 0.2)
  const mixed = [...tone(400, 0.001), ...tone(100, 0.3), ...tone(400, 0.001)]
  assert.ok(loudestDb(mixed) > -14)
  assert.ok(Math.abs(loudestDb(tone(40, 0.1)) + 23) < 0.5)
})

test('speech is long enough and loud enough; a breath or a far sound is not', () => {
  const said = tone(800, 0.1)
  assert.equal(isSpeech(600, said), true)
  assert.equal(isSpeech(MIN_VOICED_MS, said), true)
  assert.equal(isSpeech(MIN_VOICED_MS - 1, said), false)
  const far = tone(800, 0.003)
  assert.ok(loudestDb(far) < QUIET_DB)
  assert.equal(isSpeech(600, far), false)
  assert.equal(isSpeech(600, []), false)
})

test("Whisper is told the person's language: the one picked, else the app's", () => {
  assert.equal(whisperLanguage(undefined, 'pt-BR'), 'pt')
  assert.equal(whisperLanguage(undefined, 'en'), 'en')
  assert.equal(whisperLanguage(undefined, 'ar'), 'ar')
  assert.equal(whisperLanguage(undefined, 'es'), 'es')
  assert.equal(whisperLanguage('', 'es'), 'es')
  assert.equal(whisperLanguage('fr', 'pt-BR'), 'fr')
  assert.equal(whisperLanguage('auto', 'pt-BR'), 'auto')
  assert.equal(whisperLanguage('xx', 'pt-BR'), 'pt')
  assert.equal(whisperLanguage(42, 'en'), 'en')
  assert.equal(whisperLanguage(undefined, 'xx-YY'), 'auto')
  assert.ok(LANGUAGES.every((item) => /^(auto|[a-z]{2})$/.test(item.id)))
})
