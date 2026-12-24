import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const sent: any[] = []
const calls: string[] = []
const listeners: ((message: any) => void)[] = []
let reachable = true
let delivers = true
let onStatus = () => {}
let hold: Promise<void> | null = null
let sending: Promise<void> | null = null
mock.module(src('worker/bus'), {
  exports: {
    on: (fn: (message: any) => void) => {
      listeners.push(fn)
      return () => {}
    },
    send: (message: any) => {
      sent.push(message)
      calls.push(message.type + (message.again ? ' again' : ''))
    }
  }
})
mock.module(src('watch/native'), {
  exports: {
    native: {
      newCode: async () => {
        calls.push('newCode')
        return { nameplate: '4821', secret: 'qk7m3x' }
      },
      status: async () => {
        await hold
        return { supported: true, paired: true, installed: true, reachable }
      },
      addListener: (_name: string, fn: () => void) => {
        onStatus = fn
        return { remove() {} }
      },
      sendLink: async (_nameplate: string, _secret: string, again: boolean) => {
        calls.push(again ? 'sendLink again' : 'sendLink')
        await sending
        return delivers
      },
      cancelLink: async () => {
        calls.push('cancelLink')
      },
      setGateways: async () => {}
    },
    NO_WATCH: { supported: false, paired: false, installed: false, reachable: false }
  }
})

const link = await import('../src/watch/link.ts')

const heard = (message: any) => {
  for (const fn of listeners) fn(message)
}
const settle = () => new Promise((resolve) => setImmediate(resolve))
const starts = () => sent.filter((message) => message.type === 'watch-link-start')
const shown = () => link.watchLinkNow().state
const first = (state: string, more = {}) => heard({ type: 'watch-link-state', state, ...more })
const again = (state: string, more = {}) => first(state, { again: true, ...more })
const START = { type: 'watch-link-start', nameplate: '4821', secret: 'qk7m3x' }
const AGAIN = { ...START, again: true }

// signed in again with one watch on the account, the app's own link to it done
async function linked() {
  heard({ type: 'identity', state: 'none' })
  reachable = delivers = true
  heard({ type: 'rooms', rooms: [{ id: 'a' }] })
  heard({ type: 'devices', devices: [{ platform: 'watchos' }] })
  await settle()
  again('added')
  await settle()
  sent.length = calls.length = 0
}

test('the watches already on the account', () => {
  const list = [
    { platform: 'ios' },
    { platform: 'watchos' },
    { platform: 'watchossimulator' },
    { platform: 'darwin' },
    {}
  ]
  assert.deepEqual(list.filter(link.isWatch), [
    { platform: 'watchos' },
    { platform: 'watchossimulator' }
  ])
})

test('a link says whether it is again and whether the watch is slow to answer', () => {
  assert.deepEqual(
    [link.stateOf({ state: 'connecting' }).again, link.stateOf({ state: 'connecting' }).slow],
    [false, false]
  )
  const slow = link.stateOf({ state: 'connecting', again: true, slow: true })
  assert.deepEqual([slow.again, slow.slow], [true, true])
  const odd = link.stateOf({ state: 'connecting', again: 'yes', slow: 1 })
  assert.deepEqual([odd.again, odd.slow], [false, false])
  assert.equal(link.stateOf({ state: 'failed', reason: 'account' }).reason, 'account')
  assert.equal(link.stateOf({ state: 'failed', reason: 7 }).reason, '')
})

test('while the watch hasn’t answered, the screen always has a way forward', () => {
  const state = (more = {}) => ({ ...link.NONE, state: 'connecting', ...more })
  const wait = (more: object, sent: boolean, watches: boolean, words: boolean) =>
    link.waitOf(state(more), sent, watches, words)
  assert.deepEqual(wait({}, true, false, true), { note: 'first', retry: null })
  assert.deepEqual(wait({}, true, true, true), { note: 'linked', retry: null })
  assert.deepEqual(wait({ slow: true }, true, false, true), { note: 'slow', retry: 'first' })
  assert.deepEqual(wait({ slow: true }, true, true, true), { note: 'linkedSlow', retry: 'first' })
  assert.deepEqual(wait({}, false, true, true), { note: 'unsent', retry: 'first' })
  assert.deepEqual(wait({ again: true }, true, true, true), { note: 'again', retry: null })
  assert.deepEqual(
    wait({ again: true, slow: true }, true, true, true),
    { note: 'unlinked', retry: 'new' },
    'an again link no watch answers: maybe it is no longer linked'
  )
  assert.deepEqual(
    wait({ again: true, slow: true }, true, true, false),
    { note: 'slow', retry: 'again' },
    'without the words no new watch: only again'
  )
  assert.deepEqual(
    wait({ again: true, slow: true }, false, true, true),
    { note: 'unsent', retry: 'again' },
    'a code that never left this iPhone says nothing of the watch'
  )
})

test('linking again from the screen: its steps are shown, the app’s own are not', async () => {
  await linked()
  await link.relinkWatch()
  assert.deepEqual(starts(), [AGAIN])
  assert.deepEqual(calls.slice(-1), ['sendLink again'])
  assert.equal(link.watchLinkNow().sent, true)
  again('connecting')
  assert.deepEqual([shown().state, shown().again], ['connecting', true])
  again('connecting', { slow: true })
  assert.equal(shown().slow, true, 'no answer yet: the screen says so')
  again('accepting')
  assert.equal(link.phaseOf(shown().state), 'busy')
  again('added', { added: 2 })
  assert.deepEqual([shown().state, shown().added], ['added', 2])

  sent.length = 0
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  assert.deepEqual(starts(), [AGAIN], 'a new room: the app links it again by itself')
  again('connecting')
  again('added', { added: 1 })
  assert.equal(shown().added, 2, 'and that one stays off the screen')
})

test('linking again while the app’s own runs shows that one, not the last result', async () => {
  await linked()
  first('expired')
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  assert.deepEqual(starts(), [AGAIN])
  await link.relinkWatch()
  assert.equal(starts().length, 1, 'no second link over it')
  assert.deepEqual([shown().state, link.watchLinkNow().failed], ['none', ''])
  again('connecting')
  assert.equal(shown().state, 'connecting')
  again('added', { added: 1 })
  assert.equal(shown().added, 1)

  sent.length = 0
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] })
  await settle()
  again('connecting')
  await link.relinkWatch()
  assert.deepEqual(
    sent.filter((message) => message.type !== 'watch-link-start'),
    [{ type: 'get-watch-link' }],
    'answered already: its state is asked for'
  )
  again('connecting', { slow: true })
  assert.equal(shown().slow, true)
  again('added')
})

test('an again link the worker refuses shows why and keeps the app’s pending one', async () => {
  await linked()
  reachable = false
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  assert.equal(starts().length, 0, 'out of reach: the app waits')
  await link.relinkWatch()
  heard({
    type: 'error',
    request: 'watch-link-start',
    message: 'Still waiting for your other devices'
  })
  assert.equal(link.watchLinkNow().failed, 'Still waiting for your other devices')
  sent.length = 0
  reachable = true
  onStatus()
  await settle()
  assert.deepEqual(starts(), [AGAIN], 'the room still goes to the watch')
})

test('an again link that didn’t leave this iPhone is tried again as one', async () => {
  await linked()
  delivers = false
  await link.relinkWatch()
  assert.equal(link.watchLinkNow().sent, false)
  again('connecting')
  delivers = true
  sent.length = calls.length = 0
  await link.restartWatchLink(true)
  assert.deepEqual(sent, [{ type: 'get-watch-link' }], 'first the worker says what runs')
  again('connecting')
  assert.deepEqual(sent.pop(), { type: 'watch-link-cancel' })
  assert.equal(starts().length, 0, 'nothing new while it runs')
  again('cancelled')
  await settle()
  assert.deepEqual(starts(), [AGAIN])
  assert.deepEqual(
    calls,
    [
      'get-watch-link',
      'watch-link-cancel',
      'cancelLink',
      'newCode',
      'watch-link-start again',
      'sendLink again'
    ],
    'the old code is cancelled before the new one is made'
  )
  assert.equal(link.watchLinkNow().sent, true)
})

test('trying a first link again: one new link, the old code cancelled first', async () => {
  await linked()
  await link.startWatchLink()
  first('connecting')
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  sent.length = calls.length = 0
  await link.restartWatchLink(false)
  first('connecting')
  first('cancelled')
  await settle()
  await settle()
  assert.deepEqual(starts(), [START], 'the room the app wants waits for the person’s link')
  const order = calls.filter((call) => call === 'cancelLink' || call === 'newCode')
  assert.deepEqual(order.slice(0, 2), ['cancelLink', 'newCode'])
  first('connecting')
  sent.length = 0
  first('added')
  await settle()
  assert.deepEqual(starts(), [AGAIN], 'then the app’s own')
  again('added')
})

test('Cancel after Try again starts nothing', async () => {
  await linked()
  await link.startWatchLink()
  first('connecting')
  await link.restartWatchLink(false)
  first('connecting')
  link.cancelWatchLink()
  sent.length = 0
  first('cancelled')
  await settle()
  assert.equal(starts().length, 0)
})

test('trying again when the worker has no link left starts at once', async () => {
  await linked()
  await link.startWatchLink()
  first('connecting')
  sent.length = 0
  await link.restartWatchLink(false)
  first('none')
  await settle()
  assert.deepEqual(starts(), [START])
  assert.ok(!sent.some((message) => message.type === 'watch-link-cancel'))
})

test('linking again over a first link still running ends that one first', async () => {
  await linked()
  await link.startWatchLink()
  first('asking', { code: 'abc123' })
  sent.length = 0
  await link.restartWatchLink(true)
  first('asking', { code: 'abc123' })
  assert.deepEqual(sent.pop(), { type: 'watch-link-cancel' })
  first('cancelled')
  await settle()
  assert.deepEqual(starts(), [AGAIN])
})

test('the app’s own link waiting on the watch’s reach never replaces the person’s', async () => {
  await linked()
  let release = () => {}
  hold = new Promise((resolve) => (release = resolve))
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await link.relinkWatch()
  release()
  hold = null
  await settle()
  await settle()
  assert.deepEqual(starts(), [AGAIN], 'only the person’s')
  again('added')
})

test('a room another watch lacks still goes to it after a link to one watch', async () => {
  await linked()
  heard({ type: 'devices', devices: [{ platform: 'watchos' }, { platform: 'watchos' }] })
  reachable = false
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  await link.startWatchLink()
  first('connecting')
  first('added')
  await settle()
  await link.relinkWatch()
  again('added')
  sent.length = 0
  reachable = true
  onStatus()
  await settle()
  assert.deepEqual(starts(), [AGAIN])
  again('added')
})

test('an answer on its way when the screen opened is not taken for the new link', async () => {
  await linked()
  link.askWatchLink()
  sent.length = 0
  await link.restartWatchLink(true)
  assert.equal(starts().length, 0, 'it waits for the answer')
  first('none')
  await settle()
  assert.deepEqual(starts(), [AGAIN])
  assert.equal(link.watchLinkNow().failed, '')
  assert.ok(!sent.some((message) => message.type === 'watch-link-cancel'))
  again('added')
})

test('a first link over the app’s own keeps the rooms that one carried', async () => {
  await linked()
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  assert.deepEqual(starts(), [AGAIN])
  await link.startWatchLink()
  first('connecting')
  sent.length = 0
  first('added')
  await settle()
  assert.deepEqual(starts(), [AGAIN], 'the watch already linked still gets room b')
  again('added')
})

test('a room joined while the person’s link runs still goes to the watch', async () => {
  await linked()
  await link.relinkWatch()
  again('connecting')
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  sent.length = 0
  again('added')
  await settle()
  assert.deepEqual(starts(), [AGAIN], 'the app links it again for room b')
  again('added')
})

test('a refused link the person took over keeps the app’s rooms', async () => {
  await linked()
  reachable = false
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  reachable = true
  onStatus()
  await settle()
  assert.deepEqual(starts(), [AGAIN])
  await link.relinkWatch()
  heard({
    type: 'error',
    request: 'watch-link-start',
    message: 'Still waiting for your other devices'
  })
  assert.equal(link.watchLinkNow().failed, 'Still waiting for your other devices')
  sent.length = 0
  onStatus()
  await settle()
  assert.deepEqual(starts(), [AGAIN])
  again('added')
})

test('a link as a new watch over the app’s own keeps that one’s rooms', async () => {
  await linked()
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  await link.relinkWatch()
  again('connecting', { slow: true })
  await link.restartWatchLink(false)
  again('connecting', { slow: true })
  assert.deepEqual(sent.pop(), { type: 'watch-link-cancel' })
  again('cancelled')
  await settle()
  first('connecting')
  sent.length = 0
  first('added')
  await settle()
  assert.deepEqual(starts(), [AGAIN], 'room b still goes to the first watch')
  again('added')
})

test('the app’s own link that didn’t leave this iPhone stays off the screen', async () => {
  await linked()
  delivers = false
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  assert.deepEqual(sent.slice(-1), [{ type: 'watch-link-cancel' }])
  delivers = true
  await link.relinkWatch()
  assert.equal(starts().length, 1, 'Link again waits for that one to end')
  heard({ type: 'error', request: 'watch-link-start', message: 'A watch is being added' })
  assert.equal(link.watchLinkNow().failed, '', 'its error is not the person’s')
  await settle()
  assert.deepEqual(starts(), [AGAIN, AGAIN])
  again('connecting')
  assert.equal(shown().state, 'connecting')
  again('added')
})

test('Link again while the app stops its own starts once that one ended', async () => {
  await linked()
  delivers = false
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  delivers = true
  await link.relinkWatch()
  assert.equal(starts().length, 1)
  again('connecting')
  assert.equal(shown().state, 'none', 'the one ending is not shown')
  again('cancelled')
  await settle()
  assert.deepEqual(starts(), [AGAIN, AGAIN])
  again('connecting')
  assert.equal(shown().state, 'connecting')
  again('added')
})

test('the app’s start refused before its code failed to leave leaves nothing stuck', async () => {
  await linked()
  delivers = false
  let release = () => {}
  sending = new Promise((resolve) => (release = resolve))
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  assert.deepEqual(starts(), [AGAIN])
  heard({
    type: 'error',
    request: 'watch-link-start',
    message: 'Still waiting for your other devices'
  })
  release()
  sending = null
  await settle()
  delivers = true
  sent.length = 0
  await link.restartWatchLink(true)
  assert.deepEqual(starts(), [AGAIN], 'Link again goes at once')
  again('added')
})

test('the app’s own link waits behind a link the person asked for', async () => {
  await linked()
  let release = () => {}
  hold = new Promise((resolve) => (release = resolve))
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  link.askWatchLink()
  await link.restartWatchLink(false)
  release()
  hold = null
  await settle()
  await settle()
  assert.equal(starts().length, 0)
  first('none')
  await settle()
  assert.deepEqual(starts(), [START])
  first('connecting')
  sent.length = 0
  first('added')
  await settle()
  assert.deepEqual(starts(), [AGAIN])
  again('added')
})

test('a restart left behind when the screen closes is not started', async () => {
  await linked()
  await link.startWatchLink()
  first('connecting')
  await link.restartWatchLink(true)
  link.forgetRestart()
  sent.length = 0
  first('expired')
  await settle()
  assert.equal(starts().length, 0)
  assert.ok(!sent.some((one) => one.type === 'watch-link-cancel'))
})

test('Cancel or Try again on the person’s own Link again starts nothing of the app’s', async () => {
  await linked()
  await link.relinkWatch()
  again('connecting', { slow: true })
  link.cancelWatchLink()
  sent.length = 0
  again('cancelled')
  await settle()
  await settle()
  assert.equal(starts().length, 0, 'Cancel stops it')

  await link.relinkWatch()
  again('connecting', { slow: true })
  await link.restartWatchLink(true)
  again('connecting', { slow: true })
  again('cancelled')
  await settle()
  again('connecting')
  sent.length = 0
  again('added')
  await settle()
  await settle()
  assert.equal(starts().length, 0, 'the new one carried every room')
})

test('the first watch linked is not linked again for the rooms it just took', async () => {
  heard({ type: 'identity', state: 'none' })
  reachable = delivers = true
  heard({ type: 'rooms', rooms: [{ id: 'a' }] })
  heard({ type: 'devices', devices: [] })
  await settle()
  await link.startWatchLink()
  first('connecting')
  first('added')
  sent.length = 0
  heard({ type: 'devices', devices: [{ platform: 'watchos' }] })
  await settle()
  assert.equal(starts().length, 0)

  await link.startWatchLink()
  first('connecting')
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  first('added')
  await settle()
  assert.deepEqual(starts().slice(-1), [AGAIN], 'a room joined meanwhile still goes')
  again('added')
})

test('the end of the link a start replaced is not taken for the new one’s', async () => {
  await linked()
  reachable = false
  await link.relinkWatch()
  again('cancelled')
  again('connecting', { slow: true })
  await settle()
  assert.deepEqual([shown().state, shown().slow], ['connecting', true])
  assert.deepEqual(starts(), [AGAIN])
  assert.equal(calls.indexOf('cancelLink', calls.indexOf('sendLink again')), -1)
  reachable = true
  again('added')
})

test('taking over the app’s link says whether its code left this iPhone', async () => {
  await linked()
  delivers = false
  let release = () => {}
  sending = new Promise((resolve) => (release = resolve))
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  await link.relinkWatch()
  assert.equal(link.watchLinkNow().sent, false, 'not known yet')
  release()
  sending = null
  await settle()
  assert.equal(link.watchLinkNow().sent, false)
  assert.ok(!sent.some((one) => one.type === 'watch-link-cancel'), 'the screen’s own now')
  delivers = true
  again('connecting')
  again('added')
})

test('a start the worker refuses takes its code back from the watch', async () => {
  await linked()
  await link.startWatchLink()
  calls.length = 0
  heard({
    type: 'error',
    request: 'watch-link-start',
    message: 'Still waiting for your other devices'
  })
  assert.deepEqual(calls, ['cancelLink'])
})

test('nothing of the app’s starts before the worker answers the person’s first link', async () => {
  await linked()
  await link.startWatchLink()
  calls.length = 0
  sent.length = 0
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  assert.equal(starts().length, 0)
  first('cancelled')
  assert.ok(!calls.includes('cancelLink'), 'the replaced link’s end keeps the new code')
  first('connecting')
  assert.equal(shown().state, 'connecting')
  first('added')
  await settle()
  assert.deepEqual(starts(), [AGAIN], 'then the room goes')
  again('added')
})

test('none running: trying again starts at once', async () => {
  await linked()
  await link.restartWatchLink(true)
  assert.deepEqual(starts(), [AGAIN])
  assert.ok(!sent.some((message) => message.type === 'watch-link-cancel'))
  again('added')
})
