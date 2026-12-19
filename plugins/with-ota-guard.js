// The boot guard for the over-the-air bundle (STRUCTURE.md, "Over-the-air updates"; modules/capy-ota).
// pear-runtime-react-native's plugin patches the generated MainApplication.kt and AppDelegate.swift
// so a release build boots pear-runtime/ota/app.bundle when its version is newer than the app's, and
// nothing ever boots the app's own bundle again while that holds: a bundle that stops while it loads
// would stop Capy at every launch. This passes that one pick through CapyOtaGuard.choose(), which
// gives up on a bundle that was launched and never said it had started (src/lib/ota.ts) and boots
// the app's own bundle instead. One line in each file, put back after every prebuild (pear's plugin
// leaves its block alone while its version is the same, and writes it again when it changes); a
// prebuild whose block no longer has the line stops here, rather than build a phone without the
// guard. Expo's config plugins (withMainApplication, withAppDelegate), as the Expo docs show them.
// Listed before pear-runtime-react-native in app.json because a later plugin's mod runs first, so
// this one runs after its patch.
const { withAppDelegate, withMainApplication } = require('expo/config-plugins')

const KOTLIN_PICK =
  'if (bundle.exists() && pearOtaSemVerNewer(version, native)) bundle.absolutePath else null'
const KOTLIN_GUARDED =
  'if (bundle.exists() && pearOtaSemVerNewer(version, native)) dev.ciranda.capy.ota.CapyOtaGuard.choose(context, bundle.absolutePath, version) else null'
const SWIFT_PICK = 'return pearOtaSemVerNewer(version, native) ? bundle : fallback'
const SWIFT_GUARDED =
  'return pearOtaSemVerNewer(version, native) ? CapyOtaGuard.choose(bundle, version: version, fallback: fallback) : fallback'
// internal, as Expo's own `internal import Expo` above it and the `internal import CapyOta` that
// autolinking writes into ExpoModulesProvider.swift: a plain import next to those is an error in
// Xcode's Swift ("ambiguous implicit access level for import of 'CapyOta'")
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
