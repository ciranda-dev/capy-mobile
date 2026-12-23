import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { pictureInPicture } = require('../plugins/with-picture-in-picture.js')

test('the main activity may go into a small window and is not made again on the way', () => {
  const activity: { $: Record<string, string> } = {
    $: {
      'android:name': '.MainActivity',
      'android:configChanges': 'keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode'
    }
  }
  pictureInPicture(activity)
  assert.equal(activity.$['android:supportsPictureInPicture'], 'true')
  const changes = activity.$['android:configChanges'].split('|')
  for (const change of ['screenSize', 'smallestScreenSize', 'screenLayout', 'orientation']) {
    assert.ok(changes.includes(change), change)
  }
  assert.ok(changes.includes('uiMode'), 'what was there stays')
  assert.equal(new Set(changes).size, changes.length, 'nothing twice')
})

test('an activity with no configChanges gets only what the small window needs', () => {
  const activity: { $: Record<string, string> } = { $: { 'android:name': '.MainActivity' } }
  pictureInPicture(activity)
  assert.equal(
    activity.$['android:configChanges'],
    'screenSize|smallestScreenSize|screenLayout|orientation'
  )
})
