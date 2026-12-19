// Android: the worker's blob server (hypercore-blob-server on 127.0.0.1, the docs' way to play and
// show what Hyperblobs holds) serves photos, files, voice and video messages over plain HTTP on the
// phone itself. Android refuses cleartext HTTP from an app that targets API 28 or later; the debug
// build allows it everywhere (the template's debug manifest), so a release build would show no
// photo and play no message. This network security config allows cleartext to the loopback only
// (and to the emulator's alias for the computer, where a debug build finds Metro), and keeps it
// off for every other host. iOS needs nothing: its App Transport Security allows local networking
// (NSAllowsLocalNetworking). Source: Android's "Network security configuration" docs and Expo's
// config plugins (withDangerousMod for the resource, withAndroidManifest for the attribute).
const fs = require('fs')
const path = require('path')
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins')

const CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by plugins/with-loopback-http.js: cleartext only to this phone's own servers -->
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">127.0.0.1</domain>
    <domain includeSubdomains="false">localhost</domain>
    <domain includeSubdomains="false">10.0.2.2</domain>
  </domain-config>
</network-security-config>
`

module.exports = function withLoopbackHttp(config) {
  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const dir = path.join(config.modRequest.platformProjectRoot, 'app/src/main/res/xml')
      await fs.promises.mkdir(dir, { recursive: true })
      await fs.promises.writeFile(path.join(dir, 'network_security_config.xml'), CONFIG)
      return config
    }
  ])
  return withAndroidManifest(config, (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults)
    application.$['android:networkSecurityConfig'] = '@xml/network_security_config'
    return config
  })
}
