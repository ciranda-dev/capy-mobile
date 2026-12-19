// What QVAC's engine says of memory, as a sentence a person reads (src/ai/errors.ts; NEXT-ROUND-
// MOBILE-0.0.4 item 18: a call's notes said "Failed to load model: Failed to initialize context").
// Run with `npm run test:unit` (Node's own test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NO_ROOM, humanOf, isNoRoom } from '../src/ai/errors.ts'

test('the engine’s words for memory become the sentence, and say it was the memory', () => {
  for (const said of [
    'Failed to load model: Failed to initialize context',
    'failed to initialize the context',
    'llama_init_from_model: failed to allocate compute buffers',
    'ggml_metal_buffer_init: error: failed to allocate buffer',
    'std::bad_alloc',
    'Out of memory',
    'cannot allocate memory for the KV cache'
  ]) {
    assert.equal(isNoRoom(said), true, said)
    assert.deepEqual(humanOf(said), { message: NO_ROOM, noRoom: true })
  }
  assert.ok(!NO_ROOM.includes('context'), 'never the engine’s word')
})

test('anything else is the worker’s own sentence, as it was', () => {
  for (const said of [
    'This is too long for the model on this computer to read, even in parts.',
    'Not during a call on this phone',
    'The AI stopped answering.'
  ]) {
    assert.deepEqual(humanOf(said), { message: said, noRoom: false })
  }
  assert.deepEqual(humanOf(undefined), { message: '', noRoom: false })
  assert.equal(isNoRoom(42), false)
})
