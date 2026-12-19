// The upload key's plugin (plugins/with-upload-key.js): a release build is signed with the keystore
// the build's environment names, and with the template's debug keystore only when none is named; it
// writes its block once however often prebuild runs, and stops the prebuild when the template no
// longer has the lines it changes. Run with `npm run test:unit` (Node's own test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { withUploadKeyGradle } = require('../plugins/with-upload-key.js')

// The lines of Expo 55's app/build.gradle the plugin reads, as a prebuild leaves them
const GRADLE = `def jscFlavor = 'io.github.react-native-community:jsc-android:2026004.+'

android {
    namespace 'dev.ciranda.capy'
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            minifyEnabled enableMinifyInReleaseBuilds
        }
    }
}
`

test('the release build takes the upload key the environment names, the debug one stays for debug', () => {
  const out = withUploadKeyGradle(GRADLE)
  assert.match(
    out,
    /def capyUploadStore = System\.getenv\('CAPY_UPLOAD_STORE_FILE'\)\n\nandroid \{/
  )
  assert.match(out, /signingConfigs \{\n {8}if \(capyUploadStore\) \{\n {12}upload \{/)
  assert.match(out, /storeFile file\(capyUploadStore\)/)
  assert.match(out, /def passwordFile = System\.getenv\('CAPY_UPLOAD_PASSWORD_FILE'\)/)
  assert.match(out, /if \(!passwordFile\) throw new GradleException\("\[with-upload-key\] /)
  assert.match(out, /def password = new File\(passwordFile\)\.text\.trim\(\)/)
  assert.match(out, /keyAlias System\.getenv\('CAPY_UPLOAD_KEY_ALIAS'\) \?: 'capy'/)
  assert.match(
    out,
    /release \{\n(?: +\/\/[^\n]*\n)+ +signingConfig capyUploadStore \? signingConfigs\.upload : signingConfigs\.debug\n/
  )
  // the debug build keeps the debug keystore, and no password or path is written in the file
  assert.match(out, /debug \{\n {12}signingConfig signingConfigs\.debug\n/)
  assert.doesNotMatch(out, /storePassword '(?!android')/)
})

test('a prebuild run again writes nothing twice', () => {
  const once = withUploadKeyGradle(GRADLE)
  assert.equal(withUploadKeyGradle(once), once)
  assert.equal(once.split('capyUploadStore = ').length, 2)
})

test('a template without the lines it changes stops the prebuild', () => {
  assert.throws(
    () => withUploadKeyGradle(GRADLE.replace('signingConfigs {', 'signing {')),
    /no android \{ signingConfigs/
  )
  assert.throws(
    () =>
      withUploadKeyGradle(
        GRADLE.replace(/release \{([\s\S]*?)signingConfig signingConfigs\.debug/, 'release {$1')
      ),
    /no release build signed with signingConfigs\.debug/
  )
})
