const fs = require('fs')
const path = require('path')
const { withMainApplication } = require('expo/config-plugins')

// until holepunchto/pear-runtime-react-native#9 ships: SDK 58's Gradle plugin needs the version its pear-runtime-reload module lacks
const VERSION = "version = '1.0.0'\n"

function versioned(contents) {
  if (/^version\s*=/m.test(contents)) return contents
  const end = contents.indexOf('\n}\n')
  if (!contents.startsWith('plugins {') || end === -1) {
    throw new Error(
      '[with-reload-version] pear-runtime-reload/android/build.gradle has no plugins { … } block: check plugins/with-reload-version.js against the plugin'
    )
  }
  return contents.slice(0, end + 3) + '\n' + VERSION + contents.slice(end + 3)
}

module.exports = function withReloadVersion(config) {
  return withMainApplication(config, (config) => {
    const root = config.modRequest.projectRoot
    const file = path.join(root, 'modules', 'pear-runtime-reload', 'android', 'build.gradle')
    if (fs.existsSync(file)) fs.writeFileSync(file, versioned(fs.readFileSync(file, 'utf8')))
    return config
  })
}
module.exports.versioned = versioned
