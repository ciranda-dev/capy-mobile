import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { versioned } = require('../plugins/with-reload-version.js')

const GRADLE = `plugins {
  id 'com.android.library'
  id 'expo-module-gradle-plugin'
}

layout.buildDirectory = rootProject.layout.buildDirectory.dir("pear-runtime-reload")

android {
  namespace 'to.holepunch.pear.runtime'
  defaultConfig {
    versionCode 1
    versionName '1.0.0'
  }
}
`

test('the reload module gets a version after its plugins, once', () => {
  const once = versioned(GRADLE)
  assert.match(once, /^plugins \{[^}]*\}\n\nversion = '1\.0\.0'\n\nlayout\.buildDirectory/)
  assert.equal(versioned(once), once, 'a second prebuild changes nothing')
})

test('a module that already names its version is left as it is', () => {
  const upstream = GRADLE.replace('\nlayout', "\nversion = '2.0.0'\n\nlayout")
  assert.equal(versioned(upstream), upstream)
})

test('a template without a plugins block stops the prebuild', () => {
  assert.throws(() => versioned('android {\n}\n'), /no plugins/)
})
