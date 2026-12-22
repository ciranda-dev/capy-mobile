import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const asked: any[] = []
const voip: boolean[] = []
const stored: Record<string, any> = {}
let sets = 0
let token = ''
let answer = 200
const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
mock.module(src('media/native'), {
  exports: {
    native: {
      setVoip: (on: boolean) => voip.push(on),
      voipToken: () => Promise.resolve(token),
      addListener: () => ({ remove() {} })
    }
  }
})
mock.module(src('store/settings'), {
  exports: {
    get: (key: string) => stored[key],
    set: (key: string, value: any) => {
      sets++
      stored[key] = value
    }
  }
})
globalThis.fetch = ((url: string, init: any) => {
  asked.push({ url, method: init.method, body: JSON.parse(init.body) })
  if (answer === 0) return Promise.reject(new Error('offline'))
  return Promise.resolve({ ok: answer === 200, status: answer })
}) as any

const { syncVoip, stopVoip, voipGateway } = await import('../src/push/voip.ts')

const GATEWAY = 'https://watch.example'
const A = 'a'.repeat(64)
const B = 'b'.repeat(64)
const C = 'c'.repeat(64)

test('only an https gateway with no path is one', () => {
  assert.equal(voipGateway(GATEWAY), GATEWAY)
  assert.equal(voipGateway('http://watch.example'), null)
  assert.equal(voipGateway('https://watch.example/v1'), null)
  assert.equal(voipGateway(undefined), null)
})

test('no gateway: PushKit is never asked for', async () => {
  assert.deepEqual([...(await syncVoip([A], null))], [])
  assert.deepEqual(voip, [])
})

test('no token yet: nothing is sent, the rings stay with Firebase', async () => {
  assert.deepEqual([...(await syncVoip([A], GATEWAY))], [])
  assert.deepEqual(voip, [true])
  assert.equal(asked.length, 0)
})

test('the rings go to the gateway once, sorted, and again only when they change', async () => {
  token = 'd'.repeat(64)
  assert.deepEqual([...(await syncVoip([B, A, A], GATEWAY))], [A, B])
  assert.deepEqual(asked.splice(0), [
    { url: GATEWAY + '/v1/push/voip', method: 'POST', body: { token, topics: [A, B] } }
  ])
  const before = sets
  assert.deepEqual([...(await syncVoip([A, B], GATEWAY))], [A, B])
  assert.equal(asked.length, 0, 'the same rings: nothing sent')
  assert.equal(sets, before, 'nor kept again, which would start the sync again')
  await syncVoip([A], GATEWAY)
  assert.deepEqual(asked.splice(0)[0].body.topics, [A])
})

test('an unreachable gateway still rings what it took last, and is not asked again for the same', async () => {
  answer = 0
  assert.deepEqual([...(await syncVoip([A, B], GATEWAY))], [A], 'what it took before')
  answer = 503
  assert.deepEqual([...(await syncVoip([A, B], GATEWAY))], [A])
  assert.equal(asked.splice(0).length, 1, 'asked once for those rings')
  answer = 200
})

test('what it took for another token rings nothing', async () => {
  token = 'e'.repeat(64)
  answer = 0
  assert.deepEqual([...(await syncVoip([A], GATEWAY))], [])
  asked.length = 0
  answer = 200
})

test('no rings to give (Do not disturb): the token is let go', async () => {
  assert.deepEqual([...(await syncVoip([], GATEWAY))], [])
  assert.deepEqual(asked.splice(0), [
    { url: GATEWAY + '/v1/push/voip', method: 'DELETE', body: { token } }
  ])
})

test('turning pushes off lets PushKit and the gateway go', async () => {
  await syncVoip([A], GATEWAY)
  asked.length = 0
  voip.length = 0
  await stopVoip(GATEWAY)
  assert.deepEqual(voip, [false])
  assert.deepEqual(asked.splice(0), [
    { url: GATEWAY + '/v1/push/voip', method: 'DELETE', body: { token } }
  ])
})

test('a gateway with no VoIP yet (404): the rings stay with Firebase, and it is not asked again until the next launch', async () => {
  answer = 404
  assert.deepEqual([...(await syncVoip([A], GATEWAY))], [])
  assert.equal(asked.splice(0).length, 1)
  assert.deepEqual([...(await syncVoip([A, C], GATEWAY))], [])
  assert.equal(asked.length, 0)
  answer = 200
})

test('with no VoIP at the gateway, turning pushes off only lets PushKit go', async () => {
  voip.length = 0
  await stopVoip(GATEWAY)
  assert.deepEqual(voip, [false])
  assert.equal(asked.length, 0, 'a gateway without VoIP is not asked')
  assert.equal(stored.voipHeld, null)
})
