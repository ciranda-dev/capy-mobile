import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { CAPACITIES, MAX_CAPACITY } from '../src/screens/rooms/lib/capacity.ts'
import words from '../src/screens/rooms/strings.ts'

const require = createRequire(import.meta.url)

test('a secure room offers the sizes the worker accepts, and every language says so', () => {
  const worker = require(
    new URL('../node_modules/capy-worker/workers/lib/secure.js', import.meta.url).pathname
  )
  assert.equal(MAX_CAPACITY, worker.MAX_CAPACITY)
  assert.deepEqual([CAPACITIES[0], CAPACITIES.at(-1)], [2, worker.MAX_CAPACITY])
  const key = `2 to ${MAX_CAPACITY} people, chat and one call, then erased with no choice. No files, transcripts, minutes or AI.`
  for (const lang of ['pt-BR', 'es', 'ar'] as const) {
    const text = String(words[lang][key] ?? '')
    assert.ok(text, lang + ' has the sentence')
    assert.match(text, new RegExp(String(MAX_CAPACITY)), lang + ' says ' + MAX_CAPACITY)
  }
})
