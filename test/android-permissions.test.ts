import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const manifest = fs.readFileSync(
  new URL('../modules/capy-media/android/src/main/AndroidManifest.xml', import.meta.url),
  'utf8'
)

test('the call module declares no Bluetooth permission: a headset is routed with setCommunicationDevice, or SCO before Android 12', () => {
  assert.doesNotMatch(manifest, /BLUETOOTH/)
})
