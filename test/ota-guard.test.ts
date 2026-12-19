// The boot guard's plugin (plugins/with-ota-guard.js): it routes pear-runtime-react-native's pick
// of the over-the-air bundle through CapyOtaGuard.choose() in both generated files, once however
// often prebuild runs, and stops the prebuild when pear's boot code no longer has the line.
// Run with `npm run test:unit` (Node's own test runner, the TypeScript stripped by Node).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { guardMainApplication, guardAppDelegate } = require('../plugins/with-ota-guard.js')

// The lines pear-runtime-react-native's OTA v4 block writes, as a prebuild leaves them
const KOTLIN = `package dev.ciranda.capy

import android.app.Application

private fun pearOtaBundle(context: android.content.Context): String? {
  if (BuildConfig.DEBUG) return null
  return try {
    if (bundle.exists() && pearOtaSemVerNewer(version, native)) bundle.absolutePath else null
  } catch (e: Exception) {
    null
  }
}
`

const SWIFT = `internal import Expo
import React
import ReactAppDependencyProvider

class ReactNativeDelegate: ExpoReactNativeFactoryDelegate {
  override func bundleURL() -> URL? {
#if DEBUG
    return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    let native = "0.0.3"
    return pearOtaSemVerNewer(version, native) ? bundle : fallback
#endif
  }
}
`

test('Android: the pick goes through the guard, once', () => {
  const once = guardMainApplication(KOTLIN)
  assert.match(
    once,
    /pearOtaSemVerNewer\(version, native\)\) dev\.ciranda\.capy\.ota\.CapyOtaGuard\.choose\(context, bundle\.absolutePath, version\) else null/
  )
  assert.equal(once.includes(') bundle.absolutePath else null'), false, "pear's own pick is gone")
  assert.equal(guardMainApplication(once), once, 'a second prebuild changes nothing')
})

test('iOS: the pick goes through the guard and the module is imported, once', () => {
  const once = guardAppDelegate(SWIFT)
  assert.match(
    once,
    /\? CapyOtaGuard\.choose\(bundle, version: version, fallback: fallback\) : fallback/
  )
  const at = once.indexOf('internal import CapyOta\n')
  assert.ok(at > 0 && at < once.indexOf('import React'), 'with the other imports')
  assert.equal(once.match(/^internal import CapyOta$/gm)?.length, 1)
  assert.equal(once.match(/^import CapyOta$/gm), null, 'never a plain import next to internal ones')
  assert.equal(guardAppDelegate(once), once, 'a second prebuild changes nothing')
})

test('iOS: a plain import of the module left by an older plugin becomes internal', () => {
  const old = guardAppDelegate(SWIFT).replace('internal import CapyOta', 'import CapyOta')
  const fixed = guardAppDelegate(old)
  assert.equal(fixed.match(/^internal import CapyOta$/gm)?.length, 1)
  assert.equal(fixed.match(/^import CapyOta$/gm), null)
})

test('boot code without the pick stops the prebuild', () => {
  assert.throws(() => guardMainApplication('class MainApplication'), /MainApplication\.kt has no/)
  assert.throws(() => guardAppDelegate('import Expo'), /AppDelegate\.swift has no/)
})
