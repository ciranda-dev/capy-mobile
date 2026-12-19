// The push plugins (plugins/push-config.js, with-push.js, with-no-push.js, 0.0.4 item 17): a build has
// push only when the maintainer's GoogleService-Info.plist is there, and then Firebase's pods go into
// the app's target once, with module maps. Run with `npm run test:unit` (Node's own test runner).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { pushPlist, APP_GROUP } = require('../plugins/push-config.js')
const { addFirebasePods } = require('../plugins/with-push.js')

test('a build has push only with the Firebase config the maintainer put there', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capy-push-'))
  const config = { _internal: { projectRoot: root } }
  const before = process.env.CAPY_FIREBASE_PLIST
  delete process.env.CAPY_FIREBASE_PLIST
  try {
    assert.equal(pushPlist(config), null, 'none: the build stays without push')
    fs.mkdirSync(path.join(root, 'secrets'))
    fs.writeFileSync(path.join(root, 'secrets', 'GoogleService-Info.plist'), '<plist/>')
    assert.equal(pushPlist(config), path.join(root, 'secrets', 'GoogleService-Info.plist'))
    process.env.CAPY_FIREBASE_PLIST = path.join(root, 'elsewhere.plist')
    assert.equal(pushPlist(config), null, 'the named file is the one that counts')
  } finally {
    if (before === undefined) delete process.env.CAPY_FIREBASE_PLIST
    else process.env.CAPY_FIREBASE_PLIST = before
    fs.rmSync(root, { recursive: true, force: true })
  }
  assert.equal(APP_GROUP, 'group.dev.ciranda.capy')
})

test("Firebase's pods go into the app's target once, with module maps", () => {
  const podfile = "target 'Capy' do\n  use_expo_modules!\n  config = use_native_modules!\nend\n"
  const out = addFirebasePods(podfile)
  assert.match(out, /use_expo_modules!\n {2}# capy push \(plugins\/with-push\.js\)\n/)
  for (const pod of ['FirebaseCore', 'FirebaseMessaging', 'GoogleUtilities', 'nanopb']) {
    assert.match(out, new RegExp(`pod '${pod}', :modular_headers => true`))
  }
  assert.equal(addFirebasePods(out), out, 'a prebuild run again writes nothing twice')
  assert.throws(() => addFirebasePods("target 'Capy' do\nend\n"), /use_expo_modules! not in/)
})
