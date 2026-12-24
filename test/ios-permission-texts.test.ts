import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { expo } = require('../app.json')

const usage = Object.entries(expo.ios.infoPlist).filter(([key]) => key.endsWith('UsageDescription'))

test('every iOS permission text has its English, Portuguese and Spanish version', () => {
  assert.ok(usage.length >= 6)
  for (const [lang, file] of Object.entries(expo.locales)) {
    const { ios } = require('.' + file)
    for (const [key, english] of usage) {
      assert.ok(ios[key], lang + ' has ' + key)
      if (lang === 'en') assert.equal(ios[key], english, 'en repeats the Info.plist text of ' + key)
      else assert.notEqual(ios[key], english, lang + ' translates ' + key)
    }
  }
})

// a plugin's own text would replace the Info.plist one and leave the translations about another sentence
test('the camera, photo and Face ID plugins say what the Info.plist says', () => {
  const plist = expo.ios.infoPlist
  const said: Record<string, string> = {
    cameraPermission: plist.NSCameraUsageDescription,
    microphonePermission: plist.NSMicrophoneUsageDescription,
    photosPermission: plist.NSPhotoLibraryUsageDescription,
    faceIDPermission: plist.NSFaceIDUsageDescription
  }
  for (const entry of expo.plugins) {
    if (!Array.isArray(entry) || !entry[1]) continue
    for (const [option, text] of Object.entries(entry[1])) {
      if (option in said) assert.equal(text, said[option], entry[0] + ' ' + option)
    }
  }
})
