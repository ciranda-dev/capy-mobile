// Android: the release build (the APK for GitHub and the AAB for Google Play) is signed with Capy's
// own key when the build is told where it is, and never with the template's public debug keystore
// for a store. React Native's "Publishing to Google Play Store" puts an upload key's signing config
// in android/app/build.gradle; android/ is generated here, so this config plugin writes it there
// at every prebuild (Expo's withAppBuildGradle, as the Expo docs show config plugins). The key is
// named by the environment of the build, never by the repository:
//  - CAPY_UPLOAD_STORE_FILE: the keystore (Ciranda's key, kept outside the repository; with Play
//    App Signing it is the upload key, and Google keeps the app signing key);
//  - CAPY_UPLOAD_PASSWORD_FILE: a file that holds its password (read by Gradle at build time,
//    never printed), the store's and the key's;
//  - CAPY_UPLOAD_KEY_ALIAS: the key's alias, `capy` when unset.
// Without CAPY_UPLOAD_STORE_FILE the release build stays signed with the debug keystore, as the
// template's is: a local test build only, which Play refuses and no installed Capy takes as an
// update. With it set and no password file the build stops, rather than sign with another key.
// The block is written once (a marker) and a prebuild whose template no longer has the lines it
// changes stops here, as plugins/with-ota-guard.js does.
const { withAppBuildGradle } = require('expo/config-plugins')

const MARKER = '// plugins/with-upload-key.js'
const SIGNING_CONFIGS = /^(\s*)signingConfigs \{\n/m
const RELEASE_SIGNING =
  /(\n\s*release \{\n(?:\s*\/\/[^\n]*\n)*\s*)signingConfig signingConfigs\.debug\n/
const ANDROID_BLOCK = /^android \{\n/m

const NO_PASSWORD =
  '[with-upload-key] CAPY_UPLOAD_STORE_FILE names a keystore: set CAPY_UPLOAD_PASSWORD_FILE to the file that holds its password'
const UPLOAD_STORE = `${MARKER}: Capy's upload key, when the build names it (see the plugin)
def capyUploadStore = System.getenv('CAPY_UPLOAD_STORE_FILE')

`

function uploadConfig(indent) {
  const i = indent + '    '
  return [
    `${i}if (capyUploadStore) {`,
    `${i}    upload {`,
    `${i}        def passwordFile = System.getenv('CAPY_UPLOAD_PASSWORD_FILE')`,
    `${i}        if (!passwordFile) throw new GradleException(${JSON.stringify(NO_PASSWORD)})`,
    `${i}        def password = new File(passwordFile).text.trim()`,
    `${i}        storeFile file(capyUploadStore)`,
    `${i}        storePassword password`,
    `${i}        keyAlias System.getenv('CAPY_UPLOAD_KEY_ALIAS') ?: 'capy'`,
    `${i}        keyPassword password`,
    `${i}    }`,
    `${i}}`,
    ''
  ].join('\n')
}

function withUploadKeyGradle(contents) {
  if (contents.includes(MARKER)) return contents
  if (!ANDROID_BLOCK.test(contents) || !SIGNING_CONFIGS.test(contents)) {
    throw new Error(
      '[with-upload-key] app/build.gradle has no android { signingConfigs { … } } to add the upload key to: check plugins/with-upload-key.js against the template'
    )
  }
  if (!RELEASE_SIGNING.test(contents)) {
    throw new Error(
      '[with-upload-key] app/build.gradle has no release build signed with signingConfigs.debug: check plugins/with-upload-key.js against the template'
    )
  }
  return contents
    .replace(ANDROID_BLOCK, (line) => UPLOAD_STORE + line)
    .replace(SIGNING_CONFIGS, (line, indent) => line + uploadConfig(indent))
    .replace(
      RELEASE_SIGNING,
      (line, before) =>
        before + 'signingConfig capyUploadStore ? signingConfigs.upload : signingConfigs.debug\n'
    )
}

module.exports = function withUploadKey(config) {
  return withAppBuildGradle(config, (config) => {
    if (config.modResults.language !== 'groovy') {
      throw new Error('[with-upload-key] app/build.gradle is not Groovy')
    }
    config.modResults.contents = withUploadKeyGradle(config.modResults.contents)
    return config
  })
}

module.exports.withUploadKeyGradle = withUploadKeyGradle
