import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { blindPeers, pushPeers, watchPeers } = require('../package.json').capy

test("the watch's blind peers keep the rooms and forward no phone push", () => {
  assert.ok(Array.isArray(watchPeers))
  for (const key of watchPeers) {
    assert.ok(blindPeers.includes(key), `${key} is in blindPeers, so the worker takes it`)
    assert.ok(!pushPeers.includes(key), `${key} is not in pushPeers`)
  }
})
