// expo-notifications writes aps-environment into every build; listed before it since a later plugin's mod runs first
const { withEntitlementsPlist } = require('expo/config-plugins')
const { pushPlist } = require('./push-config')

module.exports = function withNoPush(config) {
  return withEntitlementsPlist(config, (config) => {
    if (!pushPlist(config)) delete config.modResults['aps-environment']
    return config
  })
}
