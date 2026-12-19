// iOS: no push unless the build has it. Capy's own notifications are local ones the phone schedules
// itself (src/notifications.ts), and without the maintainer's Firebase config (push-config.js) it
// never asks for a push token. But expo-notifications' config plugin writes the aps-environment
// entitlement into every build, which makes signing turn on the Push Notifications capability for
// the App ID (and lets the app reach Apple's push service for a token). This takes it out again,
// unless the build has notifications while Capy is closed (with-push.js, mobile 0.0.4 item 17).
// Expo's config plugins (withEntitlementsPlist), as the Expo docs show them; it is listed before
// expo-notifications in app.json because a later plugin's mod runs first, so this one runs after it.
const { withEntitlementsPlist } = require('expo/config-plugins')
const { pushPlist } = require('./push-config')

module.exports = function withNoPush(config) {
  return withEntitlementsPlist(config, (config) => {
    if (!pushPlist(config)) delete config.modResults['aps-environment']
    return config
  })
}
