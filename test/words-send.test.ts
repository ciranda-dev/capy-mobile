import './ts-imports.ts'
import { test, mock, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const sent: any[] = []
const listeners: ((message: any) => void)[] = []
mock.module(src('worker/bus'), {
  exports: {
    on: (fn: (message: any) => void) => {
      listeners.push(fn)
      return () => {}
    },
    send: (message: any) => sent.push(message)
  }
})
mock.module(src('i18n'), { exports: { t: (text: string) => text, lang: 'en' } })

const send = await import('../src/screens/settings/wordsSend.ts')
const offer = await import('../src/screens/settings/wordsOffer.ts')
const link = await import('../src/screens/settings/deviceLink.ts')

const heard = (message: any) => {
  for (const fn of listeners) fn(message)
}
const key = (n: number) => String(n).repeat(64)
const ID = 'a1b2c3d4e5f60718'
const OTHER = '0123456789abcdef'
const device = (over: Record<string, unknown>) => ({
  key: key(1),
  name: 'iPhone · abc123',
  platform: 'ios',
  at: 1,
  seen: 1,
  opened: true,
  me: false,
  words: false,
  linked: true,
  by: null,
  current: true,
  since: 1,
  code: 'abc123',
  nickname: '',
  ...over
})
const yes = () => Promise.resolve(true)
const no = () => Promise.resolve(false)
function later() {
  let open: (ok: boolean) => void = () => {}
  const promise = new Promise<boolean>((resolve) => {
    open = resolve
  })
  return { gate: () => promise, open }
}

beforeEach(() => {
  send.forgetSend()
  offer.forgetOffer()
  heard({ type: 'device-link-state', state: 'none' })
  sent.length = 0
})

test('a send state from the worker is checked field by field', () => {
  const now = 1000
  assert.deepEqual(
    send.sendStateOf(
      {
        state: 'waiting',
        device: key(2),
        name: 'Mac · ybndrf',
        platform: 'darwin',
        code: 'ybndrf',
        expires: now + 600000,
        slow: true
      },
      now
    ),
    {
      state: 'waiting',
      device: key(2),
      name: 'Mac · ybndrf',
      platform: 'darwin',
      code: 'ybndrf',
      expires: now + 600000,
      slow: true,
      why: ''
    }
  )
  assert.deepEqual(
    send.sendStateOf({ device: 'nothex', code: 'ABC!!!', expires: now * 1e9, slow: 'yes' }, now),
    {
      state: 'none',
      device: '',
      name: '',
      platform: '',
      code: '',
      expires: now + 60 * 60 * 1000,
      slow: false,
      why: ''
    }
  )
})

test('a device’s code is the worker’s: the first six z-base-32 letters of its key', () => {
  assert.equal(send.codeOf('a1b2c3d4' + '00'.repeat(28)), 'wg3c8i')
  assert.equal(send.codeOf('ff'.repeat(32)), '999999')
  assert.equal(send.codeOf('0123456789abcdef'.repeat(4)), 'yrtwk3')
  assert.equal(send.codeOf('nope'), '')
  const failed = send.sendStateOf({ state: 'failed', device: 'ff'.repeat(32), expires: 0 })
  assert.equal(failed.code, '999999', 'a failed send without a code is still matched to its device')
})

test('each send state has its phase', () => {
  assert.deepEqual(
    [
      'waiting',
      'asked',
      'sending',
      'sent',
      'declined',
      'expired',
      'cancelled',
      'failed',
      'none',
      'odd'
    ].map(send.sendPhaseOf),
    ['waiting', 'asked', 'busy', 'done', 'ended', 'ended', 'ended', 'ended', 'idle', 'idle']
  )
})

test('only another opened device without the words, not a watch, can take them', () => {
  const list = [
    device({ key: key(1), me: true }),
    device({ key: key(2), words: true }),
    device({ key: key(3), platform: 'watchos' }),
    device({ key: key(4), platform: 'watchossimulator' }),
    device({ key: 'short' }),
    device({ key: key(7), opened: false }),
    device({ key: key(5) }),
    device({ key: key(6), platform: 'darwin' })
  ]
  assert.deepEqual(
    send.takers(list as any).map((one) => one.key),
    [key(5), key(6)]
  )
  assert.deepEqual(send.takers(null), [])
})

test('the device is named as the worker names it, or by its type and code', () => {
  assert.equal(
    send.receiverOf({ name: 'Work Mac', platform: 'darwin', code: 'ybndrf' }),
    'Work Mac'
  )
  assert.equal(send.receiverOf({ name: '', platform: 'darwin', code: 'ybndrf' }), 'Mac · ybndrf')
  assert.equal(send.receiverOf({ name: '', platform: '', code: '' }), 'Device')
})

test('a refused lock sends nothing', async () => {
  assert.equal(await send.sendAfter(key(5), no, () => true), 'refused')
  assert.equal(await offer.acceptAfter(no), false)
  heard({ type: 'device-link-state', state: 'asked' })
  assert.equal(await link.acceptAfter(no, true), false)
  heard({ type: 'words-offer', id: ID, state: 'offered', from: { name: 'Work Mac' } })
  assert.equal(await offer.acceptAfter(no), false)
  assert.deepEqual(sent, [])
})

test('a passed lock sends one message, and only once it has passed', async () => {
  const lock = later()
  const done = send.sendAfter(key(5), lock.gate, () => true)
  await Promise.resolve()
  assert.deepEqual(sent, [], 'nothing while the lock asks')
  lock.open(true)
  assert.equal(await done, 'sent')
  assert.deepEqual(sent, [{ type: 'words-send-start', device: key(5) }])
})

test('a device that can no longer take the words is not sent to, before or after the lock', async () => {
  assert.equal(await send.sendAfter('nope', yes, () => true), 'gone')
  assert.equal(await send.sendAfter(key(5), yes, () => false), 'gone')
  let takes = true
  const lock = later()
  const done = send.sendAfter(key(5), lock.gate, () => takes)
  takes = false
  lock.open(true)
  assert.equal(await done, 'gone')
  assert.deepEqual(sent, [])
})

test('a send: the worker’s steps, a start error cleared by a later state, a cancel error apart', () => {
  heard({
    type: 'error',
    request: 'words-send-start',
    message: 'That device keeps your 24 words already'
  })
  assert.deepEqual(send.sendViewOf(send.snapshot()).phase, 'failed')
  heard({ type: 'words-send-state', state: 'waiting', device: key(5), slow: false })
  assert.equal(send.snapshot().failed, '', 'a later state clears the error')
  assert.equal(send.sendViewOf(send.snapshot()).phase, 'waiting')
  send.cancelSend()
  heard({ type: 'error', request: 'words-send-cancel', message: 'Not now' })
  assert.deepEqual(
    send.sendViewOf(send.snapshot()),
    { phase: 'waiting', state: send.snapshot().state, note: 'Not now' },
    'still live, the cancel error as a note'
  )
  heard({ type: 'words-send-state', state: 'cancelled', device: key(5) })
  assert.equal(send.snapshot().cancelFailed, '')
  heard({ type: 'error', request: 'get-words-send', message: 'No account' })
  assert.equal(send.snapshot().failed, 'No account')
  heard({ type: 'error', request: 'watch-link-start', message: 'other' })
  assert.equal(send.snapshot().failed, 'No account', 'another request’s error')
  send.askSend()
  heard({ type: 'identity', state: 'none' })
  assert.deepEqual(send.snapshot(), { state: send.NO_SEND, failed: '', cancelFailed: '' })
  assert.deepEqual(sent, [{ type: 'words-send-cancel' }, { type: 'get-words-send' }])
})

test('a view for one device ignores another device’s send', () => {
  heard({ type: 'words-send-state', state: 'waiting', device: key(5), code: 'ybndrf' })
  assert.equal(send.sendViewOf(send.snapshot(), 'ybndrf').phase, 'waiting')
  assert.equal(send.sendViewOf(send.snapshot(), 'abc123').phase, 'idle')
  heard({ type: 'words-send-state', state: 'failed', device: 'ff'.repeat(32), expires: 0 })
  assert.equal(send.sendViewOf(send.snapshot(), '999999').phase, 'ended')
})

test('adding a device: the words go along only when asked, never with a decline', async () => {
  link.answer(false, true)
  heard({ type: 'device-link-state', state: 'asked' })
  assert.equal(await link.acceptAfter(yes), true)
  assert.equal(await link.acceptAfter(yes, true), true)
  heard({ type: 'device-link-state', state: 'expired' })
  assert.equal(await link.acceptAfter(yes, true), false, 'the link left asked during the lock')
  assert.deepEqual(sent, [
    { type: 'device-link-answer', accept: false },
    { type: 'device-link-answer', accept: true },
    { type: 'device-link-answer', accept: true, words: true }
  ])
})

test('an offer from the worker is checked field by field', () => {
  const now = 1000
  assert.deepEqual(
    offer.offerOf(
      {
        state: 'offered',
        id: ID,
        from: { name: 'Work Mac', platform: 'darwin', code: 'ybndrf' },
        expires: now + 600000
      },
      now
    ),
    {
      state: 'offered',
      id: ID,
      from: { name: 'Work Mac', platform: 'darwin', code: 'ybndrf' },
      expires: now + 600000
    }
  )
  assert.deepEqual(offer.offerOf({ from: 'Mac', id: 'xyz', expires: 'soon' }, now), offer.NO_OFFER)
  assert.equal(offer.offerOf({ from: { code: 'XXXXXX' } }).from.code, '')
})

test('each offer state has its phase', () => {
  assert.deepEqual(
    ['offered', 'taking', 'taken', 'declined', 'expired', 'cancelled', 'failed', 'none'].map(
      offer.offerPhaseOf
    ),
    ['asked', 'busy', 'done', 'ended', 'ended', 'ended', 'ended', 'none']
  )
})

test('an offer accepted after the lock goes with its id', async () => {
  heard({ type: 'words-offer', id: ID, state: 'offered', from: { name: 'Work Mac' } })
  const lock = later()
  const done = offer.acceptAfter(lock.gate)
  await Promise.resolve()
  assert.deepEqual(sent, [])
  lock.open(true)
  assert.equal(await done, true)
  assert.deepEqual(sent, [{ type: 'words-offer-accept', id: ID }])
})

test('an offer replaced during the lock sends nothing and says so', async () => {
  heard({ type: 'words-offer', id: ID, state: 'offered', from: { name: 'Work Mac' } })
  const lock = later()
  const done = offer.acceptAfter(lock.gate)
  heard({ type: 'words-offer', id: OTHER, state: 'offered', from: { name: 'Someone' } })
  lock.open(true)
  assert.equal(await done, false)
  assert.equal(offer.snapshot().failed, offer.REPLACED)
  heard({ type: 'words-offer', id: OTHER, state: 'offered', from: { name: 'Someone' } })
  assert.equal(offer.snapshot().failed, offer.REPLACED, 'the same offer again keeps the warning')

  const gone = later()
  const ended = offer.acceptAfter(gone.gate)
  heard({ type: 'words-offer', id: OTHER, state: 'cancelled', from: { name: 'Someone' } })
  gone.open(true)
  assert.equal(await ended, false, 'an offer that ended during the lock')
  assert.deepEqual(sent, [])
})

test('an offer: errors routed here, a decline, then logged out', () => {
  heard({ type: 'words-offer', id: ID, state: 'offered', from: { name: 'Work Mac' } })
  for (const request of ['words-offer-accept', 'words-offer-decline', 'get-words-offer']) {
    heard({ type: 'error', request, message: request })
    assert.equal(offer.snapshot().failed, request)
  }
  heard({ type: 'words-offer', id: ID, state: 'taking', from: { name: 'Work Mac' } })
  assert.equal(offer.snapshot().failed, '', 'a new state clears the error')
  offer.declineOffer()
  offer.askOffer()
  heard({ type: 'identity', state: 'none' })
  assert.deepEqual(offer.snapshot(), { offer: offer.NO_OFFER, failed: '' })
  assert.deepEqual(sent, [{ type: 'words-offer-decline' }, { type: 'get-words-offer' }])
})

test('a device link answered after the gate goes only to the device that asked', async () => {
  const asking = {
    type: 'device-link-state',
    state: 'asked',
    expires: Date.now() + 600000,
    code: ''
  }
  heard({ ...asking, name: 'iPhone', platform: 'ios' })
  const lock = later()
  const done = link.acceptAfter(lock.gate)
  heard({ ...asking, name: 'Pixel', platform: 'android' })
  lock.open(true)
  assert.equal(await done, false)
  assert.equal(await link.acceptAfter(no), false)
  assert.deepEqual(sent, [])
  assert.equal(await link.acceptAfter(yes), true)
  assert.deepEqual(sent, [{ type: 'device-link-answer', accept: true }])
})

test('a failed send carries the worker’s why', () => {
  heard({ type: 'words-send-state', state: 'failed', device: key(5), why: 'No such device' })
  assert.equal(send.snapshot().state.why, 'No such device')
  assert.equal(send.sendViewOf(send.snapshot()).phase, 'ended')
})

test('a decline’s error is dropped once the offer is no longer live', () => {
  heard({ type: 'words-offer', id: ID, state: 'expired', from: { name: 'Work Mac' } })
  heard({
    type: 'error',
    request: 'words-offer-decline',
    message: 'No words are waiting for this device'
  })
  assert.equal(offer.snapshot().failed, '')
})
