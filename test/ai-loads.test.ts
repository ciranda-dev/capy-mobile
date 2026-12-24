import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const events: string[] = []
const busyAfterRoom: boolean[] = []
let gate: Promise<void> = Promise.resolve()
const kinds: Record<string, any> = {}
;(globalThis as any).__DEV__ = false

class AiError extends Error {
  cancelled = false
}

mock.module('react', { exports: { useSyncExternalStore: () => null } })
mock.module('expo-file-system', {
  exports: {
    Directory: class {
      exists = false
      delete() {}
    },
    File: class {},
    Paths: { cache: '/cache' }
  }
})
mock.module(src('ai/client'), {
  exports: {
    AiError,
    built: () => true,
    running: () => true,
    send: (frame: any) => events.push('send ' + frame.t),
    fail() {},
    settle() {},
    on: () => () => {},
    homeDir: () => '/home'
  }
})
mock.module(src('store/settings'), { exports: { get: () => null, set() {} } })
mock.module(src('ai/device'), {
  exports: {
    keepOutOfBackups() {},
    qvacSize: () => Promise.resolve(0),
    qvacRemove: () => Promise.resolve(true)
  }
})
mock.module(src('ai/photo'), { exports: { PHOTO_MODEL: 'FLUX', fitOf: (fit: unknown) => fit } })
mock.module(src('ai/state'), {
  exports: {
    emptyKind: () => ({}),
    forgetClosed() {},
    hasModel: () => true,
    legacySnapshot: () => null,
    historyOf: () => ({}),
    loading: () => 'WHISPER_BASE_Q8_0',
    loadBegan: () => events.push('begin'),
    loadEnded: () => events.push('end'),
    remember() {},
    picked: () => null,
    set() {},
    setKind: (kind: string, next: any) => (kinds[kind] = { ...kinds[kind], ...next }),
    setTranscribing() {},
    snapshot: () => ({ kinds: { ocr: {}, llm: {}, asr: {}, embed: {} }, nmtComing: null }),
    subscribe: () => () => {},
    lastReading: () => null,
    measure: () => Promise.resolve(null)
  }
})
mock.module(src('ai/worklet'), {
  exports: {
    makeRoom: (kind: string) => {
      events.push('room ' + kind)
      return gate
    },
    STATUS_WAIT: 1000,
    ask: (key: string) => {
      events.push('ask ' + key)
      return Promise.resolve({})
    },
    cancel: (id: string) => events.push('cancel ' + id),
    configure() {},
    hold() {},
    homeReady: Promise.resolve(),
    modelFor: (kind: string) =>
      ({ ocr: 'OCR_DOCTR_RECOGNIZER', asr: 'WHISPER_BASE_Q8_0' })[kind] ?? 'QWEN3_1_7B_INST_Q4',
    modelJobs: new Set(),
    newId: (prefix: string) => prefix + ':1',
    onSimulator: () => Promise.resolve(false),
    photoDownloads: new Set(),
    progress: new Map(),
    refresh: () => Promise.resolve(null),
    release() {},
    stop: () => Promise.resolve(),
    unavailableError: () => new Error('unavailable'),
    withTimeout: (promise: Promise<unknown>) => promise,
    readerAside: async () => {
      events.push('aside')
      await gate
    },
    modelBusy: () => busyAfterRoom.shift() ?? false,
    turnOf: async (kind: string, stopped: () => boolean) => {
      events.push('turn ' + kind)
      await gate
      if (stopped()) throw Object.assign(new AiError('Cancelled'), { cancelled: true })
    }
  }
})
mock.module(src('i18n'), { exports: { lang: 'en', t: (text: string) => text } })
mock.module(src('media/native'), { exports: { native: {}, onPlayer: () => () => {} } })
mock.module(src('screens/settings/prefs'), { exports: { get: () => null, set() {} } })
mock.module(src('lock/state'), {
  exports: { subscribe: () => () => {}, snapshot: () => ({ locked: false }) }
})
mock.module(src('ai/errors'), { exports: { humanOf: (message: string) => ({ message }) } })

const ai = await import(src('ai/index'))
const readAloud = await import(src('ai/readAloud'))

function held() {
  let open: () => void = () => {}
  gate = new Promise<void>((resolve) => (open = resolve))
  return open
}

test('a photo, translation or voice model is asked for only once the reader is gone', async () => {
  events.length = 0
  await ai.translate('hi', { to: 'pt' })
  await ai.nmtDownload('opus-en-pt')
  await ai.translateMessage('hi', { to: 'pt', secure: false }).promise
  await ai.editPhoto('/p.jpg', 'brighter', { onStep() {}, onDownload() {} }).promise
  await readAloud.downloadVoice()
  readAloud.read('hi', 'message')
  await new Promise((resolve) => setImmediate(resolve))
  const asks = events.filter((one) => one.startsWith('ask ') && !one.includes('status'))
  assert.deepEqual(asks, [
    'ask nmt:1',
    'ask load:nmt:opus-en-pt',
    'ask message:1',
    'ask photo:1',
    'ask load:tts',
    'ask speak:1'
  ])
  const steps = events.filter((one) => one !== 'begin')
  for (const ask of asks) {
    assert.equal(steps[steps.indexOf(ask) - 1], 'aside', ask + ' waits for the reader to go')
  }
})

test('a job cancelled while the reader goes is never sent', async () => {
  events.length = 0
  const open = held()
  const translating = ai.translateMessage('hi', { to: 'pt', secure: false })
  const editing = ai.editPhoto('/p.jpg', 'brighter', { onStep() {}, onDownload() {} })
  readAloud.read('hi', 'message')
  translating.cancel()
  editing.cancel()
  readAloud.stop()
  open()
  await assert.rejects(translating.promise, (err: any) => err.cancelled === true)
  await assert.rejects(editing.promise, (err: any) => err.cancelled === true)
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(
    events.filter((one) => one.startsWith('ask ')),
    []
  )
})

test("the reader's download waits for the job that runs and can be cancelled while it does", async () => {
  events.length = 0
  let open = held()
  const downloading = ai.download('ocr')
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(
    events.filter((one) => !one.startsWith('send')),
    ['turn ocr']
  )
  assert.equal(kinds.ocr.queued, true, 'shown as waiting its turn')
  open()
  await downloading
  assert.equal(kinds.ocr.queued, false)
  assert.deepEqual(
    events.filter((one) => !one.startsWith('send')),
    ['turn ocr', 'room ocr', 'begin', 'ask load:ocr', 'ask unload:ocr']
  )
  events.length = 0
  open = held()
  const cancelled = ai.download('ocr')
  await new Promise((resolve) => setImmediate(resolve))
  ai.cancelDownload('ocr')
  open()
  await assert.rejects(cancelled, (err: any) => err.cancelled === true)
  assert.equal(kinds.ocr.coming, null)
  assert.ok(!events.includes('ask load:ocr'), 'never loaded')
  events.length = 0
  gate = Promise.resolve()
  await ai.download('llm')
  assert.ok(!events.includes('turn llm'), 'only the reader waits')
})

test('a download cancelled while another model makes room for it is never asked for', async () => {
  events.length = 0
  let open = held()
  const asr = ai.download('asr')
  await new Promise((resolve) => setImmediate(resolve))
  ai.cancelDownload('asr')
  open()
  await assert.rejects(asr, (err: any) => err.cancelled === true)
  open = held()
  const nmt = ai.nmtDownload('opus-en-pt')
  await new Promise((resolve) => setImmediate(resolve))
  ai.cancelNmt()
  open()
  await assert.rejects(nmt, (err: any) => err.cancelled === true)
  open = held()
  const voice = readAloud.downloadVoice()
  await new Promise((resolve) => setImmediate(resolve))
  readAloud.cancelDownload()
  open()
  await voice
  assert.deepEqual(
    events.filter((one) => one.startsWith('ask load')),
    []
  )
})

test('a cancel before the load ends no other model’s loading mark, and the next download goes ahead', async () => {
  events.length = 0
  let open = held()
  const reader = ai.download('ocr')
  const photo = ai.editPhoto('/p.jpg', 'brighter', { onStep() {}, onDownload() {} })
  await new Promise((resolve) => setImmediate(resolve))
  ai.cancelDownload('ocr')
  photo.cancel()
  open()
  await assert.rejects(reader)
  await assert.rejects(photo.promise)
  assert.ok(!events.includes('end'), 'nothing of theirs was marked')
  events.length = 0
  open = held()
  open()
  await ai.download('asr')
  await ai.nmtDownload('opus-en-pt')
  await readAloud.downloadVoice()
  assert.deepEqual(
    events.filter((one) => one.startsWith('ask load')),
    ['ask load:asr', 'ask load:nmt:opus-en-pt', 'ask load:tts']
  )
})

test('a job that starts while the reader makes room sends it back to wait its turn', async () => {
  events.length = 0
  gate = Promise.resolve()
  busyAfterRoom.push(true)
  await ai.download('ocr')
  assert.deepEqual(
    events.filter((one) => one === 'turn ocr' || one === 'room ocr' || one === 'ask load:ocr'),
    ['turn ocr', 'room ocr', 'turn ocr', 'room ocr', 'ask load:ocr']
  )
})

test('a download ends its own loading mark, also when a job ran as it loaded', async () => {
  events.length = 0
  gate = Promise.resolve()
  await ai.download('asr')
  assert.deepEqual(
    events.filter((one) => one === 'begin' || one === 'end' || one === 'ask load:asr'),
    ['begin', 'ask load:asr', 'end']
  )
})
