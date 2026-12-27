import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { dark, light, withAccent } from '../src/theme/tokens.ts'
import chatStrings from '../src/screens/chat/strings.ts'

const chat = chatStrings as Record<string, Record<string, string | string[]>>

const require = createRequire(import.meta.url)

function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
}
function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

test('the seen ticks show on your own bubble in every look, both themes', () => {
  for (const base of [dark, light]) {
    for (let look = 0; look < 5; look++) {
      const p = withAccent(base, look)
      const least = base.scheme === 'dark' ? 3.5 : 2.7
      assert.ok(
        contrast(p.tickSeen, p.accent) >= least,
        `${base.scheme} look ${look}: ${p.tickSeen} on ${p.accent}`
      )
      assert.ok(contrast(p.tickSeen, p.onAccent) >= 1.6, `${base.scheme} look ${look}: vs the ink`)
    }
  }
})

test("the worker's size sentences the phone shows have their three translations (1.0.15)", () => {
  const { BYTES } = require('capy-worker/lib/limits')
  const files = require('capy-worker/lib/files')
  assert.equal(files.SEND_FILE, BYTES.file)
  const sentences = [
    `A file must be at most ${files.SEND_SIZE}`,
    files.ALONE,
    files.CLIP_FULL,
    `Files over ${files.SEND_SIZE} can't be shared here`,
    `Files over ${files.SEND_SIZE} can't be shared in this room`
  ]
  for (const code of ['pt-BR', 'es', 'ar']) {
    for (const sentence of sentences) {
      assert.equal(typeof chat[code][sentence], 'string', `${code}: ${sentence}`)
    }
  }
})
