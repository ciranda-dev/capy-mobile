import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const loaded: Record<string, boolean> = {}
const asked: string[] = []
let pending: string[] = []
let unloading: (() => void) | null = null
let frames: (frame: any) => void = () => {}
let marker: string | null = null
let ended = 0
const sends: string[] = []
let appChange: (next: string) => void = () => {}
const comingOf: Record<string, string | null> = {}

mock.module('react-native', {
  exports: {
    AppState: {
      currentState: 'active',
      addEventListener: (what: string, fn: (next: string) => void) => {
        if (what === 'change') appChange = fn
        return { remove() {} }
      }
    },
    Platform: { OS: 'ios' }
  }
})
mock.module(src('ai/client'), {
  exports: {
    built: () => true,
    setHome() {},
    start() {},
    running: () => true,
    send: (frame: any) => sends.push(frame.t + ':' + frame.kind),
    on: (fn: (frame: any) => void) => ((frames = fn), () => {}),
    onStarted: () => () => {},
    pending: () => 0,
    pendingKeys: () => pending,
    fail: () => (unloading as unknown as () => void)?.(),
    settle() {},
    ask: async (key: string) => {
      asked.push(key)
      if (unloading === null) await new Promise<void>((resolve) => (unloading = resolve))
      loaded[key.split(':')[1]] = false
      return { t: 'unloaded' }
    },
    AiError: class extends Error {}
  }
})
mock.module(src('store/settings'), {
  exports: { get: () => null, set() {}, subscribe: () => () => {} }
})
mock.module(src('ai/device'), {
  exports: { aiHome: async () => null, power: async () => ({}), memory: async () => null }
})
mock.module(src('ai/errors'), { exports: { humanOf: (err: unknown) => String(err) } })
mock.module(src('ai/state'), {
  exports: {
    snapshot: () => ({
      known: true,
      nmtComing: null,
      kinds: Object.fromEntries(
        ['llm', 'embed', 'asr', 'ocr', 'tts', 'photo'].map((kind) => [
          kind,
          { loaded: !!loaded[kind], coming: comingOf[kind] ?? null }
        ])
      )
    }),
    downloaded: () => [],
    historyOf: () => null,
    language: () => 'en',
    lastReading: () => null,
    loading: () => marker,
    loadEnded: () => ended++,
    measure() {},
    picked: () => null,
    remember() {},
    hasModel: () => true,
    set() {},
    setKind() {}
  }
})

const { makeRoom, setInCall, modelJobs, present, unloadSoon, readerAside, turnOf, setStuck } =
  await import(src('ai/worklet'))

test('the picture reader is let go before another model loads, and they before it', async () => {
  unloading = () => {}
  for (const kind of ['llm', 'embed', 'asr']) {
    loaded.ocr = true
    asked.length = 0
    await makeRoom(kind)
    assert.deepEqual(asked, ['unload:ocr'], kind)
  }
  Object.assign(loaded, { llm: true, asr: true, ocr: false })
  asked.length = 0
  await makeRoom('ocr')
  assert.deepEqual(asked.sort(), ['unload:asr', 'unload:llm'])
})

test('a call keeps its transcription: the reader never lets it go, and it never waits for the reader', async () => {
  Object.assign(loaded, { asr: true, ocr: false, llm: false })
  asked.length = 0
  setInCall(true)
  await makeRoom('ocr')
  setInCall(false)
  assert.deepEqual(asked, [], 'asr stays')
})

test('an unload already on its way is waited for, and a reading in flight counts as the reader loaded', async () => {
  Object.assign(loaded, { ocr: true, llm: false, asr: false })
  asked.length = 0
  unloading = null
  let done = false
  const first = makeRoom('llm').then(() => (done = true))
  const second = makeRoom('embed')
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(asked, ['unload:ocr'], 'asked once')
  assert.equal(done, false, 'the load waits for it')
  ;(unloading as unknown as () => void)()
  await Promise.all([first, second])
  loaded.ocr = false
  pending = ['ocr:1']
  asked.length = 0
  await makeRoom('llm')
  assert.deepEqual(asked, ['unload:ocr'])
  pending = []
})

test('the reader takes no model from a job that runs', async () => {
  Object.assign(loaded, { llm: true, ocr: false, asr: false })
  unloading = () => {}
  asked.length = 0
  modelJobs.add('ask:1')
  await makeRoom('ocr')
  assert.deepEqual(asked, [])
  // its own download counts as coming, so as busy: it still makes room
  await makeRoom('ocr', true)
  modelJobs.delete('ask:1')
  assert.deepEqual(asked, ['unload:llm'])
})

test('a plain check for a model lets go of nothing', async () => {
  Object.assign(loaded, { ocr: true, llm: false, asr: false })
  unloading = () => {}
  asked.length = 0
  assert.equal(await present('llm'), true)
  assert.deepEqual(asked, [])
  loaded.ocr = false
})

test('a transcription model downloading waits for the reader to go, a call does not', async () => {
  for (const own of [true, false]) {
    Object.assign(loaded, { ocr: true, llm: false, asr: false })
    asked.length = 0
    unloading = null
    let done = false
    const room = makeRoom('asr', own).then(() => (done = true))
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(asked, ['unload:ocr'])
    assert.equal(done, !own, own ? 'its download waits' : 'the call goes on')
    ;(unloading as unknown as () => void)()
    await room
  }
})

test('a reading in flight is let go of as the reader loaded', async () => {
  Object.assign(loaded, { ocr: false, llm: false, asr: false })
  unloading = () => {}
  pending = ['ocr:1']
  asked.length = 0
  unloadSoon('ocr')
  await new Promise((resolve) => setImmediate(resolve))
  pending = []
  assert.deepEqual(asked, ['unload:ocr'])
})

test('a photo, translation or voice model loads once the reader is gone', async () => {
  Object.assign(loaded, { ocr: true, llm: false, asr: false })
  unloading = null
  asked.length = 0
  let done = false
  const aside = readerAside().then(() => (done = true))
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(asked, ['unload:ocr'])
  assert.equal(done, false, 'waits for it')
  ;(unloading as unknown as () => void)()
  await aside
  asked.length = 0
  await readerAside()
  assert.deepEqual(asked, [], 'no reader: nothing asked')
})

test("the reader's own download waits for its turn, and stops when cancelled", async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    modelJobs.add('ask:1')
    let done = false
    const turn = turnOf('ocr', () => false).then(() => (done = true))
    for (let i = 0; i < 5; i++) {
      mock.timers.tick(1000)
      await new Promise((resolve) => setImmediate(resolve))
    }
    assert.equal(done, false, 'a job runs: no load beside it')
    modelJobs.delete('ask:1')
    mock.timers.tick(1000)
    await turn
    modelJobs.add('ask:2')
    let stopped = false
    const cancelled = turnOf('ocr', () => stopped)
    stopped = true
    mock.timers.tick(1000)
    await assert.rejects(cancelled, (err: any) => err.cancelled === true)
    modelJobs.delete('ask:2')
  } finally {
    mock.timers.reset()
  }
})

test("the reader's model loading for a picture ends no other model's loading mark", () => {
  marker = 'QWEN3_4B_INST_Q4_K_M'
  ended = 0
  frames({ t: 'loaded', kind: 'ocr', model: 'OCR_DOCTR_RECOGNIZER' })
  assert.equal(ended, 0)
  marker = 'OCR_DOCTR_RECOGNIZER'
  frames({ t: 'loaded', kind: 'ocr', model: 'OCR_DOCTR_RECOGNIZER' })
  assert.equal(ended, 1, "its own download's mark ends")
  marker = null
})

test("the reader's own download does not wait for itself, only for another model coming", async () => {
  comingOf.ocr = 'OCR_DOCTR_RECOGNIZER'
  await turnOf('ocr', () => false)
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    comingOf.llm = 'QWEN3_4B_INST_Q4_K_M'
    let done = false
    const turn = turnOf('ocr', () => false).then(() => (done = true))
    mock.timers.tick(1000)
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(done, false)
    comingOf.llm = null
    mock.timers.tick(1000)
    await turn
  } finally {
    mock.timers.reset()
    comingOf.ocr = null
  }
})

test('a reader the worker cannot stop is not asked to unload again until it says it did', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    Object.assign(loaded, { ocr: true, llm: false, asr: false })
    unloading = null
    const first = readerAside()
    await new Promise((resolve) => setImmediate(resolve))
    mock.timers.tick(10000)
    await first
    loaded.ocr = true
    asked.length = 0
    await readerAside()
    assert.deepEqual(asked, [], 'its unload timed out: nothing waits on it again')
    frames({ t: 'unloaded', kind: 'ocr' })
    loaded.ocr = true
    await readerAside()
    assert.deepEqual(asked, ['unload:ocr'])
    loaded.ocr = false
    setStuck('ocr')
    loaded.ocr = true
    await new Promise((resolve) => setImmediate(resolve))
    asked.length = 0
    await readerAside()
    assert.deepEqual(asked, [], 'a reading that hung leaves it stuck too')
    frames({ t: 'unloaded', kind: 'ocr' })
    loaded.ocr = false
  } finally {
    mock.timers.reset()
  }
})

test('a stuck reader is asked again once its unload fails in the worker', async () => {
  unloading = () => {}
  setStuck('ocr')
  await new Promise((resolve) => setImmediate(resolve))
  frames({ t: 'error', kind: 'ocr', message: 'unload failed' })
  Object.assign(loaded, { ocr: true, llm: false, asr: false })
  asked.length = 0
  await readerAside()
  assert.deepEqual(asked, ['unload:ocr'])
})

test('leaving Capy mid-read lets the reader go', async () => {
  Object.assign(loaded, { ocr: false, llm: false, asr: false })
  unloading = () => {}
  pending = ['ocr:1']
  asked.length = 0
  appChange('background')
  appChange('active')
  await new Promise((resolve) => setImmediate(resolve))
  pending = []
  assert.ok(asked.includes('unload:ocr'))
})

test('a reader marked stuck is still asked to unload once, behind its job', async () => {
  frames({ t: 'unloaded', kind: 'ocr' })
  Object.assign(loaded, { ocr: false, llm: false, asr: false })
  unloading = () => {}
  asked.length = 0
  sends.length = 0
  setStuck('ocr')
  assert.deepEqual(sends, ['unload:ocr'])
  assert.deepEqual(asked, [], 'nothing waits on it, so the worker can still stop when idle')
  frames({ t: 'unloaded', kind: 'ocr' })
})

test("a photo, translation or voice model waits for the reader's own download too", async () => {
  Object.assign(loaded, { ocr: false, llm: false, asr: false })
  comingOf.ocr = 'OCR_DOCTR_RECOGNIZER'
  unloading = () => {}
  asked.length = 0
  await readerAside()
  comingOf.ocr = null
  assert.deepEqual(asked, ['unload:ocr'])
})

test("an unload that waits behind the reader's own download is slow, not stuck", async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    Object.assign(loaded, { ocr: true, llm: false, asr: false })
    comingOf.ocr = 'OCR_DOCTR_RECOGNIZER'
    unloading = null
    const first = readerAside()
    await new Promise((resolve) => setImmediate(resolve))
    mock.timers.tick(10000)
    await first
    comingOf.ocr = null
    loaded.ocr = true
    asked.length = 0
    unloading = () => {}
    await readerAside()
    assert.deepEqual(asked, ['unload:ocr'])
  } finally {
    mock.timers.reset()
    loaded.ocr = false
  }
})
