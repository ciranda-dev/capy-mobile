import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
let onApp: (next: string) => void = () => {}
let onReset: (why: string) => void = () => {}

mock.module('react-native', {
  exports: {
    AppState: {
      addEventListener: (_: string, fn: (next: string) => void) => {
        onApp = fn
        return { remove() {} }
      }
    }
  }
})
mock.module('react', { exports: { useSyncExternalStore: () => null } })
mock.module(src('store/settings'), { exports: { subscribe: () => () => {} } })
mock.module(src('store/me'), {
  exports: { snapshot: () => ({ state: 'ready', me: {} }), subscribe: () => () => {} }
})
mock.module(src('screens/settings/prefs'), {
  exports: { get: () => '0', lockSetting: () => 'off' }
})
mock.module(src('screens/settings/parts/biometrics'), {
  exports: { ask: () => Promise.resolve('ok'), biometricKind: () => Promise.resolve(null) }
})
mock.module(src('i18n'), { exports: { t: (text: string) => text } })
mock.module(src('media/ear'), {
  exports: { atEar: () => false, backFromEar: () => false, onAway: () => {} }
})
mock.module(src('lock/pin'), {
  exports: {
    pinStatus: () =>
      Promise.resolve({ set: true, broken: true, damaged: true, waitMs: 0, left: 0, here: true }),
    onPinReset: (fn: (why: string) => void) => {
      onReset = fn
      return () => {}
    }
  }
})

const lock = await import('../src/lock/state.ts')
const settle = () => new Promise((resolve) => setImmediate(resolve))
const relock = () => {
  onApp('background')
  onApp('active')
}

test('only the lock screen’s way in unlocks from the new PIN screen', async () => {
  lock.initLock()
  await settle()
  assert.equal(lock.snapshot().locked, true)
  lock.choosePin('unlock')
  lock.doneChoosing()
  assert.deepEqual([lock.snapshot().locked, lock.snapshot().choosing], [false, null])

  lock.choosePin('offer')
  lock.doneChoosing()
  assert.deepEqual([lock.snapshot().locked, lock.snapshot().choosing], [false, null])

  lock.choosePin('offer')
  relock()
  assert.deepEqual(
    [lock.snapshot().locked, lock.snapshot().choosing],
    [true, null],
    'a relock wins over the offer'
  )
  lock.doneChoosing()
  assert.equal(lock.snapshot().locked, true, 'a late Set or Skip never unlocks')

  onReset('proof')
  assert.equal(lock.snapshot().choosing, 'unlock', 'the reset proof may unlock')
  lock.doneChoosing()
  assert.equal(lock.snapshot().locked, false)
})
