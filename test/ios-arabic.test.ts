import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { expo } = require('../app.json')

test('the iOS permission texts are in Arabic too', () => {
  assert.equal(expo.locales.ar, './locales/ar.json')
  const { ios } = require('.' + expo.locales.ar)
  for (const [key, english] of Object.entries(expo.ios.infoPlist)) {
    if (!key.endsWith('UsageDescription')) continue
    assert.ok(ios[key] && ios[key] !== english, 'ar translates ' + key)
  }
})
