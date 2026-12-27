import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { pinned } = require('../plugins/with-ndk.js')

test('the android project takes the ndk of QVAC, once', () => {
  const after = pinned('buildscript {\n  repositories {}\n}\n')
  assert.match(after, /^buildscript \{\n {2}ext\.ndkVersion = '29\.0\.14206865'\n/)
  assert.equal(pinned(after), after)
  assert.equal(pinned(after.replace('29.0.14206865', '27.1.12297006')), after)
  assert.match(pinned('ext { ndkVersion = "27.1.12297006" }'), /'29\.0\.14206865'/)
  assert.throws(() => pinned('plugins {}'), /buildscript/)
})
