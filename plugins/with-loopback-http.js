// Android refuses cleartext HTTP from API 28 on, so a release build would load no media from the blob server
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
