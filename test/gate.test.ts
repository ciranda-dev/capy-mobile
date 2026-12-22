import './ts-imports.ts'
import { test, mock, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

type Pin = { broken: boolean; damaged?: boolean }
const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const asked: string[] = []
const sent: any[] = []
const listeners: ((message: any) => void)[] = []
const watchers = new Set<() => void>()
let held: ((yes: boolean) => void) | null = null
const phone = {
  method: 'off',
  refreshFails: false,
  pin: null as null | Pin,
  reads: [] as Pin[],
  locked: false,
  lock: true,
  level: 1 as number | null,
  owner: 'ok',
  sure: true,
  hold: false,
  forgets: true,
  result: { success: true } as { success: boolean; error?: string }
}

mock.module(src('worker/bus'), {
  exports: {
    on: (fn: (message: any) => void) => {
      listeners.push(fn)
      return () => {}
    },
    send: (message: any) => sent.push(message)
  }
})
mock.module(src('i18n'), {
  exports: { t: (text: string) => text, capital: (text: string) => text, lang: 'en' }
})
mock.module('react-native', { exports: { Platform: { OS: 'ios' } } })
mock.module(src('lock/state'), {
  exports: {
    refresh: () => {
      asked.push('refresh')
      if (phone.refreshFails) return Promise.reject(new Error('keystore'))
      if (phone.reads.length) phone.pin = phone.reads.shift()!
      return Promise.resolve(phone.method)
    },
    snapshot: () => ({ bio: 'face', pin: phone.pin, method: phone.method, locked: phone.locked }),
    subscribe: (fn: () => void) => {
      watchers.add(fn)
      return () => watchers.delete(fn)
    },
    askLock: () => {
      asked.push('lock')
      return Promise.resolve(phone.lock)
    },
    askBiometric: (...args: unknown[]) => {
      asked.push('owner:' + args.length)
      return Promise.resolve(phone.owner)
    },
    choosePin: (how: string) => asked.push('choose:' + how)
  }
})
mock.module(src('lock/pin'), {
  exports: {
    pinForget: () => {
      asked.push('forget')
      return Promise.resolve(phone.forgets)
    }
  }
})
mock.module('expo-local-authentication', {
  exports: {
    SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_WEAK: 2, BIOMETRIC_STRONG: 3 },
    getEnrolledLevelAsync: () =>
      phone.level === null ? Promise.reject(new Error('no')) : Promise.resolve(phone.level),
    authenticateAsync: () => Promise.resolve(phone.result)
  }
})
mock.module(src('ui/confirm'), {
  exports: {
    confirm: (ask: { title: string }) => {
      asked.push('confirm:' + ask.title)
      if (!phone.hold) return Promise.resolve(phone.sure)
      return new Promise<boolean>((resolve) => {
        held = resolve
      })
    },
    cancelConfirm: () => {
      asked.push('cancel')
      held?.(false)
    }
  }
})

const { askWordsGate, forgetDamagedPin, openWithoutPin } = await import('../src/lock/gate.ts')
const { ask } = await import('../src/screens/settings/parts/biometrics.ts')
const link = await import('../src/screens/settings/deviceLink.ts')

const DAMAGED = { broken: true, damaged: true }
const OFFER = 'confirm:Capy couldn’t read your PIN'
const gate = () => askWordsGate('send', 'send your 24 words', { title: 'Send?' })
const settle = () => new Promise((resolve) => setImmediate(resolve))
const heard = (message: any) => {
  for (const fn of listeners) fn(message)
}

beforeEach(() => {
  Object.assign(phone, {
    method: 'off',
    refreshFails: false,
    pin: null,
    reads: [],
    locked: false,
    lock: true,
    level: 1,
    owner: 'ok',
    sure: true,
    hold: false,
    forgets: true
  })
  held = null
  watchers.clear()
  asked.length = 0
  sent.length = 0
})

test('Capy’s PIN when it is set, and its answer stands', async () => {
  Object.assign(phone, { method: 'pin', pin: { broken: false }, lock: false })
  assert.equal(await gate(), false)
  assert.deepEqual(asked, ['refresh', 'lock'])
})

test('Capy’s Face ID lock, or no lock at all, asks the phone with its passcode allowed', async () => {
  phone.method = 'biometric'
  assert.equal(await gate(), true)
  assert.deepEqual(asked, ['refresh', 'owner:1'], 'one argument: no biometric-only option')
  asked.length = 0
  phone.method = 'off'
  phone.owner = 'failed'
  assert.equal(await gate(), false, 'a cancel refuses')
  assert.deepEqual(asked, ['refresh', 'owner:1'])
})

test('a damaged PIN falls to the phone’s own lock, then offers a new PIN', async () => {
  Object.assign(phone, { method: 'pin', pin: DAMAGED })
  assert.equal(await gate(), true)
  await settle()
  assert.deepEqual(asked, ['refresh', 'refresh', 'owner:1', OFFER, 'choose:offer'])
  asked.length = 0
  phone.sure = false
  assert.equal(await gate(), true, 'Not now leaves the PIN as it is')
  await settle()
  assert.deepEqual(asked, ['refresh', 'refresh', 'owner:1', OFFER])
})

test('one unreadable read is not enough: a PIN that reads again goes to Capy’s PIN gate', async () => {
  Object.assign(phone, { method: 'pin', reads: [DAMAGED, { broken: false }], lock: false })
  assert.equal(await gate(), false)
  assert.deepEqual(asked, ['refresh', 'refresh', 'lock'])
})

test('a damaged PIN on a phone with no passcode asks on the confirmation first', async () => {
  Object.assign(phone, { method: 'pin', pin: DAMAGED, level: 0 })
  assert.equal(await gate(), true)
  await settle()
  assert.deepEqual(asked, ['refresh', 'refresh', 'confirm:Send?', OFFER, 'choose:offer'])
})

test('a refused phone lock offers nothing', async () => {
  Object.assign(phone, { method: 'pin', pin: DAMAGED, owner: 'failed' })
  assert.equal(await gate(), false)
  await settle()
  assert.deepEqual(asked, ['refresh', 'refresh', 'owner:1'])
})

test('a lock that can’t be read again keeps the method it last read', async () => {
  Object.assign(phone, { method: 'pin', pin: { broken: false }, refreshFails: true, lock: false })
  assert.equal(await gate(), false, 'a healthy PIN is never skipped')
  assert.deepEqual(asked, ['refresh', 'lock'])
  asked.length = 0
  phone.pin = DAMAGED
  assert.equal(await gate(), true, 'a damaged PIN that can’t be read again stays skipped')
  await settle()
  assert.deepEqual(asked, ['refresh', 'refresh', 'owner:1', OFFER, 'choose:offer'])
})

test('used-up tries go to Capy’s PIN gate, which refuses as before', async () => {
  Object.assign(phone, { method: 'pin', pin: { broken: true }, lock: false })
  assert.equal(await gate(), false)
  await settle()
  assert.deepEqual(asked, ['refresh', 'lock'])
})

test('the offer never opens over a relocked Capy, and a relock closes it', async () => {
  Object.assign(phone, { method: 'pin', pin: DAMAGED, hold: true })
  assert.equal(await gate(), true)
  phone.locked = true
  for (const fn of watchers) fn()
  await settle()
  assert.deepEqual(asked, ['refresh', 'refresh', 'owner:1', OFFER, 'cancel'])
  assert.equal(watchers.size, 0, 'it stops watching once answered')
  asked.length = 0
  phone.locked = false
  assert.equal(await gate(), true)
  phone.locked = true
  held?.(true)
  await settle()
  assert.ok(!asked.includes('choose:offer'), 'a yes after a relock opens nothing')
})

test('a PIN reset approval takes the same gate as the other flows', async () => {
  const approve = () => askWordsGate('accept', 'approve a PIN reset', { title: 'Reset?' })
  assert.equal(await approve(), true)
  assert.deepEqual(asked, ['refresh', 'owner:1'], 'no Capy lock: the phone’s own lock')
  asked.length = 0
  Object.assign(phone, { method: 'pin', pin: { broken: true }, lock: false })
  assert.equal(await approve(), false, 'used-up tries still refuse')
  assert.deepEqual(asked, ['refresh', 'lock'])
  asked.length = 0
  phone.pin = DAMAGED
  assert.equal(await approve(), true)
  await settle()
  assert.deepEqual(asked, ['refresh', 'refresh', 'owner:1', OFFER, 'choose:offer'])
})

test('turning a damaged PIN off: a refusal or a lock error never forgets it', async () => {
  phone.owner = 'failed'
  assert.equal(await forgetDamagedPin('Turn off the lock'), 'refused')
  phone.owner = 'error'
  await assert.rejects(forgetDamagedPin('Turn off the lock'))
  Object.assign(phone, { level: 0, sure: false })
  assert.equal(await forgetDamagedPin('Turn off the lock'), 'refused')
  assert.ok(!asked.includes('forget'))
  asked.length = 0
  phone.sure = true
  assert.equal(await forgetDamagedPin('Turn off the lock'), 'done')
  phone.forgets = false
  assert.equal(await forgetDamagedPin('Turn off the lock'), 'failed')
  assert.deepEqual(asked, [
    'confirm:Turn off the lock',
    'forget',
    'confirm:Turn off the lock',
    'forget'
  ])
})

test('the lock screen past a damaged PIN: the phone’s lock, else its own button, then a new PIN', async () => {
  phone.pin = DAMAGED
  assert.equal(await openWithoutPin(), true)
  assert.deepEqual(asked, ['refresh', 'owner:1', 'choose:unlock'])
  asked.length = 0
  phone.level = 0
  assert.equal(await openWithoutPin(), true, 'no passcode: the button was the question')
  assert.deepEqual(asked, ['refresh', 'choose:unlock'])
  asked.length = 0
  Object.assign(phone, { level: 1, owner: 'failed' })
  assert.equal(await openWithoutPin(), false)
  assert.deepEqual(asked, ['refresh', 'owner:1'])
  asked.length = 0
  phone.owner = 'error'
  await assert.rejects(openWithoutPin())
  assert.deepEqual(asked, ['refresh', 'owner:1'])
})

test('the lock screen reads the PIN again: one that reads fine goes back to the PIN pad', async () => {
  Object.assign(phone, { pin: DAMAGED, reads: [{ broken: false }] })
  assert.equal(await openWithoutPin(), false)
  assert.deepEqual(asked, ['refresh'], 'the phone’s lock is not asked')
  asked.length = 0
  Object.assign(phone, { pin: DAMAGED, refreshFails: true })
  assert.equal(await openWithoutPin(), true, 'a second read that fails counts as damaged')
  assert.deepEqual(asked, ['refresh', 'owner:1', 'choose:unlock'])
})

test('a stale Face ID lock on a phone with no passcode asks on a confirmation', async () => {
  Object.assign(phone, { method: 'biometric', level: 0 })
  assert.equal(await gate(), true)
  assert.deepEqual(asked, ['refresh', 'confirm:Send?'])
  asked.length = 0
  Object.assign(phone, { level: null, owner: 'none' })
  assert.equal(await gate(), true, 'the phone says it has no passcode')
  assert.deepEqual(asked, ['refresh', 'owner:1', 'confirm:Send?'])
})

test('only a sure no-passcode answer falls to the confirmation', async () => {
  phone.owner = 'error'
  await assert.rejects(gate())
  phone.owner = 'unavailable'
  await assert.rejects(gate())
  Object.assign(phone, { level: null })
  await assert.rejects(gate(), 'not available with an unreadable level')
  assert.deepEqual(asked, ['refresh', 'owner:1', 'refresh', 'owner:1', 'refresh', 'owner:1'])
})

test('no passcode: Cancel answers nothing, Continue answers once (the Add this device card)', async () => {
  phone.level = 0
  const accept = () =>
    link.acceptAfter(() => askWordsGate('accept', 'add a device', { title: 'Add?' }))
  heard({
    type: 'device-link-state',
    state: 'asked',
    expires: Date.now() + 600000,
    name: 'iPhone',
    platform: 'ios',
    code: ''
  })
  phone.sure = false
  assert.equal(await accept(), false)
  assert.deepEqual(sent, [])
  phone.sure = true
  assert.equal(await accept(), true)
  assert.deepEqual(sent, [{ type: 'device-link-answer', accept: true }])
  assert.deepEqual(asked, ['refresh', 'confirm:Add?', 'refresh', 'confirm:Add?'])
})

test('another device asking while the gate is up gets nothing, above all no words', async () => {
  const ask = (name: string, platform: string) =>
    heard({
      type: 'device-link-state',
      state: 'asked',
      expires: Date.now() + 600000,
      name,
      platform,
      code: ''
    })
  ask('iPhone', 'ios')
  const swapped = await link.acceptAfter(async () => {
    ask('Pixel', 'android')
    return true
  }, true)
  assert.equal(swapped, false)
  assert.deepEqual(sent, [])
})

test('the phone’s answers: only a cancel, a failed try or a lockout refuse', async () => {
  const cases: [string, string][] = [
    ['user_cancel', 'failed'],
    ['authentication_failed', 'failed'],
    ['lockout', 'failed'],
    ['user_fallback', 'fallback'],
    ['not_enrolled', 'none'],
    ['passcode_not_set', 'none'],
    ['not_available', 'unavailable'],
    ['system_cancel', 'error'],
    ['app_cancel', 'error'],
    ['timeout', 'error']
  ]
  for (const [error, answer] of cases) {
    phone.result = { success: false, error }
    assert.equal(await ask('reason'), answer, error)
  }
  phone.result = { success: true }
  assert.equal(await ask('reason'), 'ok')
})
