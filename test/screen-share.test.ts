// Sharing the phone's screen in a call (0.0.4 item 6). What it sends follows the desktop's screen
// (camera.js SCREEN, adapt.js shareFor and createRate's cap): the bitrate each person gets shrinks
// as more take the screen, never under SCREEN's min, and a lower ceiling takes it down at once. And
// the iOS extension the plugin puts in the app (plugins/with-screen-share.js) is a broadcast upload
// extension in Capy's app group, at the app's version. Run with `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { SCREEN, SCREEN_SEND, createRate, screenShareFor } from '../src/media/rules.ts'

const require = createRequire(import.meta.url)
const { infoPlistOf, entitlementsOf } = require('../plugins/with-screen-share.js')

test('the screen is sent as the desktop sends its own: 10 a second, a keyframe every 3 s', () => {
  assert.equal(SCREEN.fps, 10)
  assert.equal(SCREEN.keyEvery, 30)
  assert.equal(SCREEN.bitrate, 2500000)
  assert.equal(SCREEN.min, 500000)
  assert.equal(SCREEN_SEND, 8000000)
})

test('each person who takes the screen gets a share of 8 Mbit/s, between its min and its max', () => {
  assert.equal(screenShareFor(1), 2500000)
  assert.equal(screenShareFor(3), 2500000)
  assert.equal(screenShareFor(4), 2000000)
  assert.equal(screenShareFor(10), 800000)
  assert.equal(screenShareFor(40), 500000)
  // nobody, or a count that isn't one: as for one (nothing is encoded for nobody anyway)
  assert.equal(screenShareFor(0), 2500000)
  assert.equal(screenShareFor(Number.NaN), 2500000)
})

test('a lower ceiling takes the bitrate down at once, a higher one lets it climb later', () => {
  const rate = createRate({ start: SCREEN.start, min: SCREEN.min, max: SCREEN.bitrate })
  assert.equal(rate.bitrate, 1200000)
  assert.equal(rate.cap(screenShareFor(10)), true)
  assert.equal(rate.bitrate, 800000)
  assert.equal(rate.cap(screenShareFor(1)), false)
  assert.equal(rate.bitrate, 800000)
  // a good link climbs back, a step at a time (adapt.js)
  rate.update('good', 0)
  const next = rate.update('good', 5000)
  assert.ok(next !== null && next > 800000)
  assert.ok(rate.bitrate <= SCREEN.bitrate)
})

test('the extension is a broadcast upload extension in the app group, at the app’s version', () => {
  const config = {
    name: 'Capy',
    version: '0.0.4',
    ios: { bundleIdentifier: 'dev.ciranda.capy', buildNumber: '6' }
  }
  const info = infoPlistOf(config)
  assert.match(info, /<string>com\.apple\.broadcast-services-upload<\/string>/)
  assert.match(info, /<string>\$\(PRODUCT_MODULE_NAME\)\.SampleHandler<\/string>/)
  assert.match(info, /<key>CapyAppGroup<\/key>\s*<string>group\.dev\.ciranda\.capy<\/string>/)
  assert.match(info, /<key>CFBundleShortVersionString<\/key>\s*<string>0\.0\.4<\/string>/)
  assert.match(info, /<key>CFBundleVersion<\/key>\s*<string>6<\/string>/)
  const entitlements = entitlementsOf(config)
  assert.match(entitlements, /com\.apple\.security\.application-groups/)
  assert.match(entitlements, /<string>group\.dev\.ciranda\.capy<\/string>/)
  assert.doesNotMatch(entitlements, /keychain|aps-environment|icloud/i)
})
