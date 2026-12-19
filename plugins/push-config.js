// Whether this build has notifications while Capy is closed on iOS (mobile 0.0.4, item 17;
// src/push/index.ts): only when the maintainer's Firebase config for the app is there, a
// GoogleService-Info.plist at CAPY_FIREBASE_PLIST or secrets/GoogleService-Info.plist (gitignored,
// never committed). Without it the build is what it was: no push entitlement, no Firebase, no
// extension, and Settings says this build can't notify while Capy is closed. Shared by
// with-push.js and with-no-push.js. Android never has Firebase (with-no-google-telemetry.js).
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
