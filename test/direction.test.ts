import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const calls: string[] = []
const stored: Record<string, unknown> = { language: 'en', languageAuto: false }
const manager = {
  isRTL: true,
  allowRTL: (on: boolean) => calls.push('allow ' + on),
  forceRTL: (on: boolean) => calls.push('force ' + on)
}
;(globalThis as any).requestIdleCallback = (fn: () => void) => setTimeout(fn, 0)

mock.module('react-native', { exports: { I18nManager: manager } })
mock.module('expo-localization', { exports: { getLocales: () => [{ languageTag: 'ar-AE' }] } })
mock.module('expo-modules-core', {
  exports: {
    reloadAppAsync: () => {
      calls.push('reload')
      return Promise.resolve()
    }
  }
})
mock.module(src('store/settings'), {
  exports: {
    get: (key: string) => stored[key],
    set: (key: string, value: unknown) => (stored[key] = value),
    flush() {}
  }
})

const settle = () => new Promise((resolve) => setTimeout(resolve, 300))

test('a first launch an RTL phone opened right to left is put back to the app’s own direction', async () => {
  const { applyDirection } = await import(src('i18n') + '?first')
  applyDirection()
  await settle()
  assert.ok(calls.includes('force false'))
  assert.equal(calls.filter((one) => one === 'reload').length, 1, 'reloaded into it once')
})

test('a launch still against it after that reload is not reloaded again', async () => {
  calls.length = 0
  const { applyDirection } = await import(src('i18n') + '?again')
  applyDirection()
  await settle()
  assert.deepEqual(calls, ['allow false', 'force false'])
})

test('a launch in the app’s own direction reloads nothing', async () => {
  calls.length = 0
  manager.isRTL = false
  const { applyDirection } = await import(src('i18n') + '?right')
  applyDirection()
  await settle()
  assert.deepEqual(calls, ['allow false'])
})

test('a launch that matches ends the guard, so a later mismatch is put back again', async () => {
  calls.length = 0
  manager.isRTL = true
  const { applyDirection } = await import(src('i18n') + '?later')
  applyDirection()
  await settle()
  assert.equal(calls.filter((one) => one === 'reload').length, 1)
})
