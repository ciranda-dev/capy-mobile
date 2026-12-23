import './ts-imports.ts'
import { test, mock, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const native = {
  status: (): Promise<any> => Promise.resolve({}),
  verify: (_pin: string): Promise<any> => Promise.resolve({}),
  set: (_pin: string): Promise<any> => Promise.resolve({}),
  forget: (): Promise<any> => Promise.resolve(true)
}

mock.module(src('worker/bus'), { exports: { on: () => () => {}, send: () => {} } })
mock.module('expo-modules-core', { exports: { requireOptionalNativeModule: () => native } })

const { pinForget, pinSet, pinStatus, pinVerify } = await import('../src/lock/pin.ts')

const DAMAGED = { ok: false, waitMs: 0, left: 0, broken: true, damaged: true }
const USED_UP = { ok: false, waitMs: 0, left: 0, broken: true }

beforeEach(() => {
  native.status = () => Promise.resolve({ set: false, broken: false, waitMs: 0, left: 5 })
})

test('a damaged record and used-up tries both read broken; only the record reads damaged', async () => {
  native.status = () => Promise.resolve({ set: true, ...DAMAGED })
  assert.deepEqual(await pinStatus(), {
    set: true,
    broken: true,
    damaged: true,
    waitMs: 0,
    left: 0,
    here: true
  })
  native.status = () => Promise.resolve({ set: true, ...USED_UP })
  const usedUp = await pinStatus()
  assert.equal(usedUp.broken, true)
  assert.equal(usedUp.damaged, false)
})

test('a status that cannot be read counts as a damaged PIN', async () => {
  native.status = () => Promise.reject(new Error('keystore'))
  const status = await pinStatus()
  assert.equal(status.set, true)
  assert.equal(status.broken, true)
  assert.equal(status.damaged, true)
})

test('answers keep damaged apart from used-up tries', async () => {
  native.verify = () => Promise.resolve(DAMAGED)
  assert.deepEqual(await pinVerify('123456'), DAMAGED)
  native.verify = () => Promise.resolve(USED_UP)
  assert.deepEqual(await pinVerify('123456'), { ...USED_UP, damaged: false })
  native.verify = () => Promise.resolve({ ok: false, waitMs: 0, left: 3, damaged: true })
  assert.equal((await pinVerify('123456')).damaged, undefined, 'damaged only with broken')
})

test('a new PIN saves only when the phone says so', async () => {
  native.set = () => Promise.resolve({ ok: true })
  assert.deepEqual(await pinSet('123456'), { ok: true })
  native.set = () => Promise.resolve({ ok: false, reason: 'set' })
  assert.deepEqual(await pinSet('123456'), { ok: false })
  assert.deepEqual(await pinSet('12345'), { ok: false }, 'not six digits')
})

test('forgetting a PIN says whether the phone did it', async () => {
  assert.equal(await pinForget(), true)
  native.forget = () => Promise.reject(new Error('keychain'))
  assert.equal(await pinForget(), false)
})
