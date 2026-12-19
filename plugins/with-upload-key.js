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
