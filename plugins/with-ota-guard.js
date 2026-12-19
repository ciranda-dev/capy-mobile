const { withAppDelegate, withMainApplication } = require('expo/config-plugins')

const KOTLIN_PICK =
  'if (bundle.exists() && pearOtaSemVerNewer(version, native)) bundle.absolutePath else null'
const KOTLIN_GUARDED =
  'if (bundle.exists() && pearOtaSemVerNewer(version, native)) dev.ciranda.capy.ota.CapyOtaGuard.choose(context, bundle.absolutePath, version) else null'
const SWIFT_PICK = 'return pearOtaSemVerNewer(version, native) ? bundle : fallback'
const SWIFT_GUARDED =
  'return pearOtaSemVerNewer(version, native) ? CapyOtaGuard.choose(bundle, version: version, fallback: fallback) : fallback'
// internal, as autolinking's internal import CapyOta: a plain import beside it is an ambiguous access level error
const SWIFT_IMPORT = 'internal import CapyOta'

function guard(contents, pick, guarded, file) {
  if (contents.includes(guarded)) return contents
  if (!contents.includes(pick)) {
    throw new Error(
      `[with-ota-guard] ${file} has no pear-runtime-react-native OTA pick to guard: check plugins/with-ota-guard.js against the plugin's new boot code`
    )
  }
  return contents.replace(pick, guarded)
}

function guardMainApplication(contents) {
  return guard(contents, KOTLIN_PICK, KOTLIN_GUARDED, 'MainApplication.kt')
}

function guardAppDelegate(contents) {
  const guarded = guard(contents, SWIFT_PICK, SWIFT_GUARDED, 'AppDelegate.swift')
  if (/^internal import CapyOta$/m.test(guarded)) return guarded
  if (/^import CapyOta$/m.test(guarded)) return guarded.replace(/^import CapyOta$/m, SWIFT_IMPORT)
  const first = guarded.search(/^import /m)
  if (first === -1) return SWIFT_IMPORT + '\n' + guarded
  return guarded.slice(0, first) + SWIFT_IMPORT + '\n' + guarded.slice(first)
}

function withOtaGuard(config) {
  config = withMainApplication(config, (config) => {
    config.modResults.contents = guardMainApplication(config.modResults.contents)
    return config
  })
  return withAppDelegate(config, (config) => {
    config.modResults.contents = guardAppDelegate(config.modResults.contents)
    return config
  })
}

module.exports = withOtaGuard
module.exports.guardMainApplication = guardMainApplication
module.exports.guardAppDelegate = guardAppDelegate
