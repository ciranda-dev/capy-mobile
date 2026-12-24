import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const sent: any[] = []
const listeners: ((message: any) => void)[] = []
const told: string[] = []
const linked: string[][] = []
let reachable = true
let onStatus = () => {}
mock.module(src('worker/bus'), {
  exports: {
    on: (fn: (message: any) => void) => {
      listeners.push(fn)
      return () => {}
    },
    send: (message: any) => sent.push(message)
  }
})
mock.module(src('watch/native'), {
  exports: {
    native: {
      newCode: async () => ({ nameplate: '4821', secret: 'qk7m3x' }),
      status: async () => ({ supported: true, paired: true, installed: true, reachable }),
      addListener: (_name: string, fn: () => void) => {
        onStatus = fn
        return { remove() {} }
      },
      sendLink: async (nameplate: string, secret: string, again: boolean) => {
        linked.push(again ? [nameplate, secret, 'again'] : [nameplate, secret])
        return true
      },
      cancelLink: async () => {},
      setGateways: async (json: string) => {
        told.push(json)
      }
    },
    NO_WATCH: { supported: false, paired: false, installed: false, reachable: false }
  }
})

const { gatewaysOf } = await import('../src/watch/gateways.ts')
const { startWatchGateways } = await import('../src/watch/sync.ts')
const link = await import('../src/watch/link.ts')

const heard = (message: any) => {
  for (const fn of listeners) fn(message)
}
const topic = (n: number) => String(n).repeat(64).slice(0, 64)
const acme = {
  type: 'org',
  orgId: 'acme',
  watchGateway: 'https://watch.acme.example/v1/relay',
  network: { blindPeers: [{ key: 'acmepeer', name: 'Acme mirror' }] },
  rooms: [
    { topic: topic(1), kind: 'public' },
    { topic: topic(2), kind: 'private' }
  ]
}
const globex = {
  type: 'org',
  orgId: 'globex',
  watchGateway: 'https://watch.globex.example/v1/relay',
  network: null,
  rooms: [{ topic: topic(3) }]
}
const lastTold = () => JSON.parse(told[told.length - 1])

test('one organization with a watch gateway: its rooms through it, with its blind peers', () => {
  assert.deepEqual(gatewaysOf([acme]), {
    orgs: [
      {
        gateway: 'https://watch.acme.example/v1/relay',
        blindPeers: ['acmepeer'],
        rooms: [topic(1), topic(2)]
      }
    ],
    others: []
  })
})

test('several organizations: each room with its own organization’s gateway', () => {
  const map = gatewaysOf([acme, globex])
  assert.deepEqual(
    map.orgs.map((org) => [org.gateway, org.rooms]),
    [
      ['https://watch.acme.example/v1/relay', [topic(1), topic(2)]],
      ['https://watch.globex.example/v1/relay', [topic(3)]]
    ]
  )
  assert.deepEqual(map.orgs[1].blindPeers, [], 'none named: the watch keeps its build’s')
})

test('a room of no organization, or of one with no watch gateway, is left to the watch’s own', () => {
  const none = { ...acme, orgId: 'none', watchGateway: null }
  const plain = { ...acme, orgId: 'plain', watchGateway: 'http://watch.acme.example/' }
  const odd = { ...globex, rooms: [{ topic: 'nope' }, {}, null] }
  assert.deepEqual(gatewaysOf([none, plain, odd as any]), { orgs: [], others: [] })
})

test('each organization goes with its name: under its gateway, or among the others with none', () => {
  const named = { ...acme, name: 'Acme' }
  const beta = { type: 'org', orgId: 'beta', name: 'Beta Studio', rooms: [{ topic: topic(4) }] }
  const idle = { ...globex, name: 'Globex', rooms: [] }
  const long = { ...beta, orgId: 'long', name: 'x'.repeat(257) }
  const map = gatewaysOf([named, beta, idle, long])
  assert.deepEqual(
    map.orgs.map((org) => [org.id, org.name, org.rooms.length]),
    [
      ['acme', 'Acme', 2],
      ['globex', 'Globex', 0]
    ],
    'one with no room yet is still named'
  )
  assert.deepEqual(
    map.others,
    [{ id: 'beta', name: 'Beta Studio', rooms: [topic(4)] }],
    'no gateway of its own: only its name, and none for a name the watch would refuse'
  )
})

test('a room another organization shares goes with this one’s rooms, named by its host', () => {
  const shared = (n: number, state: string, host: unknown = 'Globex') => ({
    id: 's' + n,
    host,
    room: 'launch',
    topic: topic(n),
    seats: 5,
    people: [],
    state,
    mine: true,
    at: 1
  })
  const beta = {
    type: 'org',
    orgId: 'beta',
    name: 'Beta Studio',
    rooms: [{ topic: topic(4) }],
    shared: [shared(6, 'joined'), shared(7, 'ended'), shared(8, 'joined', ''), shared(4, 'joined')]
  }
  assert.deepEqual(
    gatewaysOf([beta]).others,
    [
      {
        id: 'beta',
        name: 'Beta Studio',
        rooms: [topic(4), topic(6)],
        hosts: { [topic(6)]: 'Globex' }
      }
    ],
    'each still joined with a host the watch takes, each room once, its own never labelled'
  )
  const owner = { type: 'org', orgId: 'own', name: 'Owner', rooms: [{ topic: topic(6) }] }
  assert.deepEqual(
    gatewaysOf([owner, beta]).others.map((org) => org.rooms),
    [[topic(6)], [topic(4)]],
    'a room one organization has and another was shared goes once, under the one that has it'
  )

  const routed = gatewaysOf([{ ...acme, name: 'Acme', shared: [shared(6, 'joined')] }]).orgs[0]
  assert.deepEqual(
    [routed.rooms, routed.hosts],
    [[topic(1), topic(2), topic(6)], { [topic(6)]: 'Globex' }]
  )
  assert.equal('hosts' in gatewaysOf([acme]).orgs[0], false, 'none shared: the map as before')
})

test('the map goes to the watch at the start and again each time an organization changes', () => {
  startWatchGateways()
  heard({ type: 'identity', state: 'ready', enterprise: true })
  assert.deepEqual(sent.pop(), { type: 'get-orgs' })
  heard({ type: 'orgs', orgs: [{ id: 'acme' }, { id: 'globex' }] })
  assert.deepEqual(sent.splice(0), [
    { type: 'get-org', orgId: 'acme' },
    { type: 'get-org', orgId: 'globex' }
  ])
  heard(acme)
  heard(globex)
  assert.equal(lastTold().orgs.length, 2)
  const before = told.length
  heard(acme)
  assert.equal(told.length, before, 'the same map is not sent twice')

  heard({ ...acme, type: 'org-changed', watchGateway: 'https://watch2.acme.example/v1/relay' })
  assert.equal(lastTold().orgs[0].gateway, 'https://watch2.acme.example/v1/relay', 'a new gateway')
  heard({ type: 'orgs', orgs: [{ id: 'globex' }] })
  assert.deepEqual(
    lastTold().orgs.map((org: any) => org.gateway),
    ['https://watch.globex.example/v1/relay'],
    'an organization left: its rooms back to the watch’s own'
  )
  heard({ type: 'identity', state: 'none' })
  assert.deepEqual(lastTold(), { orgs: [], others: [] }, 'logged out: no organization')
})

test('a link: the iPhone’s code to its worker and to the watch, then the worker’s steps', async () => {
  sent.length = 0
  await link.startWatchLink()
  assert.deepEqual(sent.pop(), { type: 'watch-link-start', nameplate: '4821', secret: 'qk7m3x' })
  assert.deepEqual(linked.pop(), ['4821', 'qk7m3x'])
  assert.equal(link.phaseOf('connecting'), 'waiting')
  heard({ type: 'watch-link-state', state: 'asking', name: 'Watch · abc123', code: 'abc123' })
  assert.equal(link.phaseOf('asking'), 'asked')
  link.answerWatchLink(true)
  assert.deepEqual(sent.pop(), { type: 'watch-link-accept' })
  assert.deepEqual(link.stateOf({ state: 'added', rooms: 3, added: 2, expires: 'x' }), {
    state: 'added',
    expires: 0,
    name: '',
    code: '',
    rooms: 3,
    added: 2,
    again: false,
    slow: false,
    reason: ''
  })
  assert.equal(link.phaseOf('added'), 'done')
  assert.equal(link.phaseOf('expired'), 'failed')
  assert.equal(link.phaseOf('declined'), 'idle')
})

test('adding the watch that asks: only after the gate, and only the watch that asked', async () => {
  sent.length = 0
  heard({ type: 'watch-link-state', state: 'connecting' })
  assert.equal(await link.acceptAfter(() => Promise.resolve(true)), false, 'nothing asks yet')
  heard({ type: 'watch-link-state', state: 'asking', code: 'abc123' })
  assert.equal(await link.acceptAfter(() => Promise.resolve(false)), false)
  let open: (ok: boolean) => void = () => {}
  const swapped = link.acceptAfter(() => new Promise<boolean>((resolve) => (open = resolve)))
  heard({ type: 'watch-link-state', state: 'asking', code: 'ybndrf' })
  open(true)
  assert.equal(await swapped, false, 'another watch asked during the gate')
  const ended = link.acceptAfter(() => new Promise<boolean>((resolve) => (open = resolve)))
  heard({ type: 'watch-link-state', state: 'expired', code: 'ybndrf' })
  open(true)
  assert.equal(await ended, false, 'the ask ended during the gate')
  assert.deepEqual(sent, [])
  heard({ type: 'watch-link-state', state: 'asking', code: 'ybndrf' })
  assert.equal(await link.acceptAfter(() => Promise.resolve(true)), true)
  assert.deepEqual(sent, [{ type: 'watch-link-accept' }])
})

test('a map over the watch’s limits keeps the gateways first, then the names', () => {
  const routed = Array.from({ length: 40 }, (_, i) => ({ ...acme, orgId: 'r' + i, name: 'R' + i }))
  const unrouted = Array.from({ length: 40 }, (_, i) => ({
    type: 'org',
    orgId: 'u' + i,
    name: 'U' + i,
    rooms: []
  }))
  const map = gatewaysOf([...unrouted, ...routed])
  assert.equal(map.orgs.length, 40)
  assert.equal(map.others.length, 24, '64 in all')
  const big = { ...acme, rooms: Array.from({ length: 4096 }, () => ({ topic: topic(5) })) }
  const over = gatewaysOf([big, { ...globex, name: 'Globex' }])
  assert.deepEqual(
    over.orgs.map((org) => org.rooms.length),
    [4096],
    'the one that would pass 4096 rooms is left out'
  )
  const small = { ...globex, orgId: 'small', rooms: [], name: 'Small' }
  assert.deepEqual(
    gatewaysOf([big, { ...globex, name: 'Globex' }, small]).orgs.map((org) => org.id ?? ''),
    ['', 'small'],
    'and one after it that fits stays'
  )
})

test('a watch already linked is linked again by the app when the rooms grow', async () => {
  const settle = () => new Promise((resolve) => setImmediate(resolve))
  const starts = () => sent.filter((message) => message.type === 'watch-link-start')
  const again = (state: string, more = {}) =>
    heard({ type: 'watch-link-state', state, again: true, ...more })
  heard({ type: 'identity', state: 'none' })
  sent.length = 0
  linked.length = 0

  heard({ type: 'rooms', rooms: [{ id: 'a' }] })
  await settle()
  assert.deepEqual(
    sent.splice(0),
    [{ type: 'get-devices' }],
    'at the start it asks for the devices'
  )
  heard({ type: 'devices', devices: [{ platform: 'ios' }, { platform: 'watchos' }] })
  await settle()
  assert.deepEqual(starts(), [
    { type: 'watch-link-start', nameplate: '4821', secret: 'qk7m3x', again: true }
  ])
  assert.deepEqual(linked.pop(), ['4821', 'qk7m3x', 'again'], 'the watch is told it is one more')

  sent.length = 0
  heard({ type: 'rooms', rooms: [{ id: 'a' }, { id: 'b' }] })
  await settle()
  assert.deepEqual(sent, [], 'one at a time, and the devices are asked only once')
  again('asking', { code: 'abc123' })
  assert.equal(await link.acceptAfter(async () => true), false, 'its steps are not the screen’s')
  again('added', { added: 1 })
  await settle()
  assert.equal(starts().length, 1, 'then for the room that came meanwhile')
  again('failed', { reason: 'account' })
  await settle()
  assert.equal(starts().length, 1, 'refused by the account: not tried again')

  sent.length = 0
  heard({ type: 'rooms', rooms: [{ id: 'b' }] })
  await settle()
  assert.equal(starts().length, 0, 'a room left: nothing new for the watch')

  reachable = false
  heard({ type: 'rooms', rooms: [{ id: 'b' }, { id: 'c' }] })
  await settle()
  assert.equal(starts().length, 0, 'the watch out of reach: it waits')
  reachable = true
  onStatus()
  await settle()
  assert.equal(starts().length, 1, 'and goes once it is back')
  again('expired')
  await settle()
  assert.equal(starts().length, 1, 'one that never reached the watch waits for a change')
  onStatus()
  await settle()
  assert.equal(starts().length, 2, 'and is tried once more')
  again('connecting')
  again('expired')
  onStatus()
  await settle()
  assert.equal(starts().length, 2, 'then only for a new room')
  again('expired')
  await settle()
  assert.equal(starts().length, 2, 'an ended one the worker says again changes nothing')

  sent.length = 0
  heard({ type: 'watch-link-state', state: 'asking', code: 'abc123' })
  heard({ type: 'rooms', rooms: [{ id: 'b' }, { id: 'c' }, { id: 'd' }] })
  await settle()
  assert.equal(starts().length, 0, 'never while the person links a watch')
  heard({ type: 'watch-link-state', state: 'declined' })
  await settle()
  assert.equal(starts().length, 1, 'once that ended')
  again('added')

  sent.length = 0
  heard({ type: 'rooms', rooms: [{ id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'f' }] })
  await settle()
  assert.equal(starts().length, 1)
  link.askWatchLink()
  assert.ok(
    !sent.some((message: any) => message.type === 'get-watch-link'),
    'no question whose answer would read as its own'
  )
  await link.startWatchLink()
  heard({ type: 'watch-link-state', state: 'connecting' })
  assert.ok(
    !sent.some((message: any) => message.type === 'watch-link-cancel'),
    'the person’s own link replaces the app’s and is never cancelled'
  )
  heard({ type: 'watch-link-state', state: 'added' })

  sent.length = 0
  heard({ type: 'devices', devices: [{ platform: 'ios' }] })
  heard({ type: 'rooms', rooms: [{ id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }] })
  await settle()
  assert.equal(starts().length, 0, 'no watch on the account: no link')

  heard({ type: 'devices', devices: [{ platform: 'watchos' }] })
  await settle()
  assert.equal(starts().length, 1)
  heard({ type: 'watch-link-state', state: 'connecting' })
  assert.deepEqual(sent.pop(), { type: 'watch-link-cancel' }, 'a worker from before these links')
  assert.equal(await link.acceptAfter(async () => true), false, 'and nothing of it on the screen')
  sent.length = 0
  heard({ type: 'rooms', rooms: [{ id: 'z' }] })
  await settle()
  assert.equal(starts().length, 0, 'it is not asked again')
})
