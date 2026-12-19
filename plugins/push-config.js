const fs = require('fs')
const path = require('path')

const APP_GROUP = 'group.dev.ciranda.capy'
const EXTENSION = 'CapyNotificationService'

function pushPlist(config) {
  const root = config?._internal?.projectRoot || process.cwd()
  const file = process.env.CAPY_FIREBASE_PLIST || path.join('secrets', 'GoogleService-Info.plist')
  const full = path.resolve(root, file)
  return fs.existsSync(full) ? full : null
}

module.exports = { pushPlist, APP_GROUP, EXTENSION }
