const { withProjectBuildGradle } = require('expo/config-plugins')

// QVAC's addons are built with this one and load no C++ library of an older one, as React Native's 27.1:
// the version of withAndroidNdkVersion in @qvac/sdk (tetherto/qvac#5976)
const NDK = '29.0.14206865'
const VERSION = /(ndkVersion\s*=\s*)["'][^"']+["']/

function pinned(contents) {
  if (VERSION.test(contents)) return contents.replace(VERSION, `$1'${NDK}'`)
  if (!contents.includes('buildscript {')) {
    throw new Error('[with-ndk] android/build.gradle has no buildscript { … } block')
  }
  return contents.replace('buildscript {', `buildscript {\n  ext.ndkVersion = '${NDK}'`)
}

module.exports = function withNdk(config) {
  return withProjectBuildGradle(config, (config) => {
    config.modResults.contents = pinned(config.modResults.contents)
    return config
  })
}
module.exports.pinned = pinned
