import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { screenOptions } from '../src/navigation/options.ts'

test('a push, a sheet and full screen come in as the stack names them', () => {
  assert.equal(screenOptions({}).presentation, 'card')
  assert.equal(screenOptions({ presentation: 'push' }).presentation, 'card')
  assert.equal(screenOptions({ presentation: 'sheet' }).presentation, 'modal')
  assert.equal(screenOptions({ presentation: 'fullScreen' }).presentation, 'fullScreenModal')
  assert.equal(screenOptions({ presentation: 'transparent' }).presentation, 'transparentModal')
})

test('a push keeps the system back swipe, from anywhere on iOS 26', () => {
  assert.equal('fullScreenGestureEnabled' in screenOptions({}), false)
  assert.equal('gestureEnabled' in screenOptions({}), false)
})

test('a push whose content takes sideways drags goes back only from the edge', () => {
  const options = screenOptions({ backFromEdge: true })
  // false, never undefined: from iOS 26 react-native-screens turns on the back swipe from anywhere
  assert.equal(options.fullScreenGestureEnabled, false)
  assert.equal(options.presentation, 'card')
  assert.equal('gestureEnabled' in options, false)
})

test('the chat and a thread, whose messages swipe to reply, go back only from the edge', () => {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const file = path.join(here, '..', 'src', 'screens', 'chat', 'index.ts')
  const source = fs.readFileSync(file, 'utf8')
  for (const name of ['chat.Chat', 'chat.Thread']) {
    const def = source.match(new RegExp(`\\{ name: '${name.replace('.', '\\.')}'[^}]*\\}`))
    assert.ok(def, `${name} is registered`)
    assert.match(def[0], /backFromEdge: true/, `${name} goes back only from the edge`)
  }
})

test('a screen of the extension stays awake behind others, the rest freeze as the stack says', () => {
  assert.equal('freezeOnBlur' in screenOptions({}), false)
  assert.equal(screenOptions({}, true).freezeOnBlur, false)
  assert.equal(screenOptions({ backFromEdge: true }, true).freezeOnBlur, false)
})
