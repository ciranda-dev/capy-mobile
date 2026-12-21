import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { blindPeers, pushPeers, watchPeers } = require('../package.json').capy

test("the watch's blind peers keep the rooms and forward no phone push", () => {
  assert.ok(Array.isArray(watchPeers))
  for (const key of watchPeers) {
    assert.ok(blindPeers.includes(key), `${key} must also be in blindPeers, or the worker drops it`)
    assert.ok(!pushPeers.includes(key), `${key} must not be in pushPeers`)
  }
})
