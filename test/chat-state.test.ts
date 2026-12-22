import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chatState } from '../src/screens/chat/lib/chatState.ts'

test('a chat opened for a room this device lacks waits for the rooms, then says so', () => {
  assert.equal(chatState(null, false), 'loading', 'before the first list of rooms')
  assert.equal(chatState({ name: null }, false), 'loading')
  assert.equal(chatState(null, true), 'missing', 'the list came without it')
  assert.equal(chatState({ name: null }, true), 'missing', 'opened, never listed')
  assert.equal(chatState({ name: '' }, true), 'ready', 'a direct room has no name of its own')
  assert.equal(chatState({ name: 'Team' }, false), 'ready')
})
