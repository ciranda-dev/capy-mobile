import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const sent: any[] = []
const listeners: ((message: any) => void)[] = []
const told: string[] = []
const linked: string[][] = []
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
      sendLink: async (nameplate: string, secret: string) => {
        linked.push([nameplate, secret])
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
    ]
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
  assert.deepEqual(gatewaysOf([none, plain, odd as any]), { orgs: [] })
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
  assert.deepEqual(lastTold(), { orgs: [] }, 'logged out: no organization')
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
    added: 2
  })
  assert.equal(link.phaseOf('added'), 'done')
  assert.equal(link.phaseOf('expired'), 'failed')
  assert.equal(link.phaseOf('declined'), 'idle')
})
