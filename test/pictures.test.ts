import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const sent: any[] = []
const asked: any[] = []
let pending: any[] = []
let inCall = false
let model = true
let ended: () => void = () => {}
let started: () => void = () => {}
const unloaded: string[] = []
let failing = false
let busy = false
let holds = 0
let released = 0
let hang = false
const cancelled: string[] = []
let other = false
let hung: ((err: Error) => void) | null = null
let hungOk: ((frame: any) => void) | null = null
let broken = false
let badId: string | null = null
let lastDownloaded = ''
let downloading: Promise<void> | null = null
let pendingFails = false
let readyOk = true
let readies = 0
let storeFails = false
let refuse: string | false = false
let duringReady: () => void = () => {}
let rooms = 0
let stuckNow = false
let hangId: string | null = null
const badIds = new Set<string>()
const downloads: string[] = []
let verdict: string | null = 'fits'
const order: string[] = []
const notify = new Set<() => void>()
const aiNotify = new Set<() => void>()
let aiState = { known: true, kinds: { ocr: { downloaded: ['OCR_DOCTR_RECOGNIZER'] } } }
class WorkerError extends Error {}
const deleted: string[] = []
// a picture Capy was reading when it last closed
const stored: Record<string, any> = {}

let lowPower = false
const appState = {
  currentState: 'active',
  listeners: [] as ((next: string) => void)[],
  addEventListener(_: string, fn: (next: string) => void) {
    appState.listeners.push(fn)
    return { remove: () => (appState.listeners = appState.listeners.filter((one) => one !== fn)) }
  },
  set(next: string) {
    appState.currentState = next
    for (const fn of appState.listeners) fn(next)
  }
}
mock.module('react-native', {
  exports: {
    AppState: appState,
    Image: {
      getSize: (uri: string, ok: (w: number, h: number) => void) =>
        uri.endsWith('/huge') ? ok(20000, 10000) : ok(4000, 3000)
    }
  }
})
mock.module(src('ai/device'), {
  exports: { power: async () => ({ thermal: 'nominal', lowPower, charging: true, battery: 1 }) }
})
mock.module('expo-file-system', {
  exports: {
    Paths: { cache: '/cache' },
    Directory: class {
      uri: string
      exists = true
      constructor(base: string, name: string) {
        this.uri = base + '/' + name
      }
      create() {}
      delete() {
        deleted.push(this.uri)
      }
    },
    File: class {
      uri: string
      constructor(dir: unknown, name?: string) {
        this.uri = name === undefined ? String(dir) : 'file:///cache/' + name
      }
      delete() {
        deleted.push(this.uri)
      }
      static async downloadFileAsync(link: string, file: any) {
        if (link.includes('/broken?')) throw new Error('no such file')
        lastDownloaded = file.uri
        downloads.push(file.uri)
        await downloading
        return file
      }
    }
  }
})
mock.module('expo-image-manipulator', {
  exports: {
    SaveFormat: { JPEG: 'jpeg' },
    ImageManipulator: {
      manipulate: (source: any) => {
        let size =
          typeof source === 'string'
            ? { width: 4000, height: 3000 }
            : { width: source.width, height: source.height }
        const ctx = {
          release: () => {},
          resize: (to: any) => ((size = to), ctx),
          renderAsync: async () => {
            if (broken) throw new Error('not a picture')
            return {
              ...size,
              release: () => released++,
              saveAsync: async () => ({
                uri: 'file:///manipulated/' + size.width + '.jpg',
                base64: '/9j/' + size.width + 'x' + size.height
              })
            }
          }
        }
        return ctx
      }
    }
  }
})
mock.module(src('worker/bus'), {
  exports: {
    WorkerError,
    on: () => () => {},
    request: async (message: any) => {
      sent.push(message)
      if (message.type === 'get-picture-pending') {
        if (pendingFails) throw new Error('No answer from Capy')
        return { type: 'picture-pending', pictures: pending }
      }
      if (message.type === 'get-files') {
        return {
          type: 'files',
          messageId: message.messageId,
          files:
            message.messageId === 'm7'
              ? [
                  { link: 'http://127.0.0.1/report.pdf?key=k&type=application%2Fpdf' },
                  { link: 'http://127.0.0.1/m7?key=k&type=image%2Fjpeg' }
                ]
              : message.messageId === 'heic'
                ? [{ link: 'http://127.0.0.1/heic?key=k&type=application%2Foctet-stream' }]
                : [{ link: 'http://127.0.0.1/' + message.messageId + '?key=k&type=image%2Fjpeg' }]
        }
      }
      if (message.type === 'set-picture-text' && storeFails) throw new Error('No answer from Capy')
      if (message.type === 'set-picture-text' && refuse) throw new WorkerError(refuse)
      return { type: 'picture-text', messageId: message.messageId }
    }
  }
})
mock.module(src('store/me'), {
  exports: { getMe: () => ({ key: 'me' }), subscribe: () => () => {} }
})
mock.module(src('store/settings'), {
  exports: {
    get: (key: string) =>
      key === 'ocrModel' ? (model ? 'OCR_DOCTR_RECOGNIZER' : null) : (stored[key] ?? null),
    set: (key: string, value: unknown, { quiet = false } = {}) => {
      stored[key] = value
      if (!quiet) for (const fn of notify) fn()
    },
    subscribe: (fn: () => void) => (notify.add(fn), () => notify.delete(fn))
  }
})
mock.module(src('ai/state'), {
  exports: {
    snapshot: () => aiState,
    subscribe: (fn: () => void) => (aiNotify.add(fn), () => aiNotify.delete(fn)),
    verdictNow: () => Promise.resolve(verdict)
  }
})
mock.module(src('ai/worklet'), {
  exports: {
    newId: (prefix: string) => prefix + ':1',
    hold: () => holds++,
    modelBusy: () => other,
    unloadSoon: (kind: string) => {
      unloaded.push(kind)
      order.push('unload')
    },
    release() {},
    giveUp: (id: string) => {
      cancelled.push(id)
      order.push('give up')
      hung?.(new Error('given up'))
    },
    present: () => Promise.resolve((readies++, model && readyOk)),
    makeRoom: () => {
      rooms++
      duringReady()
      return Promise.resolve()
    },
    onSimulator: async () => false,
    setStuck: () => (stuckNow = true),
    isStuck: () => stuckNow,
    ask: async (_id: string, frame: any) => {
      asked.push(frame)
      if (hang || (hangId && lastDownloaded.endsWith('/' + hangId))) {
        return new Promise((resolve, reject) => {
          hung = reject
          hungOk = resolve
        })
      }
      if (
        failing ||
        (badId && lastDownloaded.endsWith('/' + badId)) ||
        [...badIds].some((id) => lastDownloaded.endsWith('/' + id))
      ) {
        throw new Error('No model on this phone')
      }
      return { t: 'image-read', text: 'Q4 plan ' + frame.image }
    }
  }
})
mock.module(src('ai/after-call'), {
  exports: {
    inACall: () => inCall,
    afterCallBusy: () => busy,
    subscribe: () => () => {},
    onCallStarted: (fn: () => void) => {
      started = fn
      return () => {}
    },
    onCallEnded: (fn: () => void) => {
      ended = fn
      return () => {}
    }
  }
})
mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })

const pictures = await import('../src/ai/pictures.ts')

// past a pause: the passes its timers start end before the next test's own
async function pastPause() {
  pending = []
  // a new AI worker, as the one a reading hung in has stopped
  stuckNow = false
  mock.timers.tick(20 * 60 * 1000)
  for (let i = 0; i < 50; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    mock.timers.tick(pictures.WAIT.GAP_MS)
  }
}

// the passes the timers start, with what is pending now
async function pastPauseKeeping() {
  for (let i = 0; i < 100; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    mock.timers.tick(pictures.WAIT.GAP_MS)
  }
}

async function run() {
  let over = false
  const done = pictures.next().finally(() => (over = true))
  for (let i = 0; i < 400 && !over; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    mock.timers.tick(pictures.WAIT.GAP_MS)
  }
  await done
}

test('a picture in a room is read at most 1920 px wide and its text stored for search', async () => {
  pending = [{ roomId: 'r', messageId: 'm1' }]
  await run()
  assert.deepEqual(asked, [{ t: 'read-image', id: 'ocr:1', image: '/9j/1920x1440' }])
  assert.deepEqual(
    sent.find((one) => one.type === 'set-picture-text'),
    {
      type: 'set-picture-text',
      roomId: 'r',
      messageId: 'm1',
      text: 'Q4 plan /9j/1920x1440'
    }
  )
  assert.deepEqual(
    deleted,
    ['file:///manipulated/1920.jpg', 'file:///cache/m1'],
    'the made JPEG and the downloaded copy are removed'
  )
})

test('nothing is read during a call or without the model, and a picture is tried once', async () => {
  sent.length = 0
  asked.length = 0
  pending = [{ roomId: 'r', messageId: 'm2' }]
  inCall = true
  await run()
  model = false
  inCall = false
  await run()
  assert.equal(sent.length, 0)
  model = true
  pending = [
    { roomId: 'r', messageId: 'm1' },
    { roomId: 'r', messageId: 'm2' }
  ]
  await run()
  assert.deepEqual(
    sent.filter((one) => one.type === 'set-picture-text').map((one) => one.messageId),
    ['m2'],
    'm1 was read already'
  )
  assert.deepEqual(
    pictures.fitOf(800, 600),
    { width: 800, height: 600 },
    'a small picture keeps its size'
  )
})

test('a picture that is not one is tried again later and stored empty once it keeps failing, one too big is not decoded', async () => {
  sent.length = 0
  broken = true
  pending = [{ roomId: 'r', messageId: 'm3' }]
  await run()
  await run()
  const stored = () => sent.filter((one) => one.type === 'set-picture-text')
  assert.equal(stored().length, 0, 'once may be memory')
  assert.ok(
    sent
      .filter((one) => one.type === 'get-picture-pending')
      .at(-1)
      .skip.includes('m3'),
    'not tried again seconds later'
  )
  mock.timers.tick(11 * 60 * 1000)
  await run()
  mock.timers.tick(11 * 60 * 1000)
  await run()
  broken = false
  assert.deepEqual(stored(), [{ type: 'set-picture-text', roomId: 'r', messageId: 'm3', text: '' }])
  sent.length = 0
  asked.length = 0
  pending = [{ roomId: 'r', messageId: 'huge' }]
  await run()
  assert.equal(asked.length, 0, 'a picture too big to decode whole is not decoded')
  sent.length = 0
  pending = [{ roomId: 'r', messageId: 'broken' }]
  await run()
  assert.equal(sent.filter((one) => one.type === 'set-picture-text').length, 0)
})

test('the end of a call starts reading again', async () => {
  deleted.length = 0
  sent.length = 0
  // Capy closed on this picture once before, and now again
  stored.ocrCrashes = {
    crashed: { roomId: 'r', key: 'me', count: 1, at: Date.now() },
    // another account's: not this one's to store, nor to stop the reader
    theirs: { roomId: 'x', key: 'them', count: 2, at: Date.now() }
  }
  stored.ocrReading = { roomId: 'r', messageId: 'crashed', key: 'me' }
  pictures.wire()
  assert.ok(deleted.includes('/cache/capy-read'), 'no picture left from a session cut short')
  assert.equal(stored.ocrReading, null)
  assert.deepEqual(stored.ocrCrashes.crashed, { roomId: 'r', key: 'me', count: 2, at: Date.now() })
  pending = [{ roomId: 'r', messageId: 'crashed' }]
  await run()
  assert.deepEqual(
    sent.filter((one) => one.type === 'set-picture-text'),
    [{ type: 'set-picture-text', roomId: 'r', messageId: 'crashed', text: '' }],
    'a picture Capy closed on twice is stored with no text, never read again'
  )
  assert.equal(stored.ocrCrashes.crashed.stored, true, 'kept, stored, and not stored again')
  sent.length = 0
  pending = [{ roomId: 'r', messageId: 'm4' }]
  ended()
  for (let i = 0; i < 30; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    mock.timers.tick(1000)
  }
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve))
  assert.ok(sent.some((one) => one.type === 'set-picture-text' && one.messageId === 'm4'))
})

test('with no picture waiting the AI worklet is not started, and the minutes after a call go first', async () => {
  holds = 0
  pending = []
  await run()
  assert.equal(holds, 0, 'nothing to read: nothing started')
  busy = true
  pending = [{ roomId: 'r', messageId: 'm5' }]
  sent.length = 0
  await run()
  assert.equal(sent.length, 0, 'minutes being written: wait')
  busy = false
  released = 0
  await run()
  assert.ok(sent.some((one) => one.type === 'set-picture-text' && one.messageId === 'm5'))
  assert.equal(released, 2, 'the decoded picture and its smaller copy are let go')
})

test('the first picture is read even after another kind of file, and not while another model works', async () => {
  sent.length = 0
  asked.length = 0
  other = true
  pending = [{ roomId: 'r', messageId: 'm7' }]
  await run()
  assert.equal(asked.length, 0, 'another model is busy: wait')
  other = false
  for (let i = 0; i < 40; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    mock.timers.tick(1000)
  }
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve))
  assert.equal(asked.length, 1, 'and looks again by itself once it is done')
  assert.ok(
    sent.some((one) => one.type === 'set-picture-text' && one.messageId === 'm7' && one.text)
  )
})

test('a link that serves a picture is told from one that serves anything else', () => {
  assert.equal(pictures.isPicture('http://127.0.0.1:4/?key=k&type=image%2Fpng'), true)
  assert.equal(pictures.isPicture('http://127.0.0.1:4/?key=k&type=application%2Fpdf'), false)
  assert.equal(pictures.isPicture('http://127.0.0.1:4/?key=k'), false)
})

test('a picture served untyped waits for a later look, and Low Power Mode holds the reading', async () => {
  sent.length = 0
  pending = [{ roomId: 'r', messageId: 'heic' }]
  await run()
  assert.equal(
    sent.filter((one) => one.type === 'set-picture-text').length,
    0,
    'never stored empty'
  )
  lowPower = true
  asked.length = 0
  pending = [{ roomId: 'r', messageId: 'm9' }]
  await run()
  assert.equal(asked.length, 0)
  lowPower = false
  mock.timers.tick(pictures.WAIT.HOLD_MS)
})

test('time in the background does not count against a reading', async () => {
  pictures.wire()
  hang = true
  cancelled.length = 0
  asked.length = 0
  pending = [{ roomId: 'r', messageId: 'bg' }]
  const done = pictures.next()
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve))
  assert.equal(asked.length, 1, 'reading')
  appState.set('background')
  mock.timers.tick(3 * 60 * 1000)
  appState.set('active')
  mock.timers.tick(1000)
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(cancelled, [], 'back on screen: the reading still has its time')
  hungOk?.({ t: 'image-read', text: '' })
  hang = false
  let over = false
  done.finally(() => (over = true)).catch(() => {})
  for (let i = 0; i < 100 && !over; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    mock.timers.tick(pictures.WAIT.GAP_MS)
  }
  assert.ok(over)
})

test('a call that starts lets go of the reading in progress and the reader', async () => {
  hang = true
  cancelled.length = 0
  unloaded.length = 0
  pending = [{ roomId: 'r', messageId: 'call' }]
  const done = pictures.next()
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve))
  inCall = true
  started()
  assert.equal(cancelled.length, 1, 'the reading is given up')
  assert.deepEqual(unloaded, ['ocr'])
  hang = false
  inCall = false
  let over = false
  done.finally(() => (over = true)).catch(() => {})
  for (let i = 0; i < 100 && !over; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    mock.timers.tick(pictures.WAIT.GAP_MS)
  }
})

test('a call that starts while a picture downloads sends no reading', async () => {
  let done: () => void = () => {}
  downloading = new Promise((resolve) => (done = resolve))
  asked.length = 0
  pending = [{ roomId: 'r', messageId: 'during' }]
  const pass = run()
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve))
  inCall = true
  done()
  await pass
  inCall = false
  downloading = null
  assert.equal(asked.length, 0, 'the call comes first')
  await run()
  assert.equal(asked.length, 1, 'read after it')
})

test('a reading that never answers is cancelled and the picture tried again another time', async () => {
  cancelled.length = 0
  hang = true
  sent.length = 0
  pending = [{ roomId: 'r', messageId: 'm6' }]
  const done = pictures.next()
  for (let i = 0; i < 200; i++) {
    await Promise.resolve()
    mock.timers.tick(1000)
  }
  await done
  hang = false
  assert.deepEqual(cancelled, ['ocr:1'])
  assert.equal(sent.filter((one) => one.type === 'set-picture-text').length, 0)
  sent.length = 0
  asked.length = 0
  pending = [{ roomId: 'r', messageId: 'm8' }]
  await run()
  assert.equal(asked.length, 0, 'paused after a reading that hung')
})

test('one picture that keeps failing is let go, and the others are read', async () => {
  await pastPause()
  sent.length = 0
  asked.length = 0
  badId = 'bad'
  pending = [
    { roomId: 'r', messageId: 'bad' },
    { roomId: 'r', messageId: 'good1' }
  ]
  await run()
  await run()
  await run()
  const skip = sent.filter((one) => one.type === 'get-picture-pending').at(-1).skip
  assert.ok(skip.includes('bad'), 'not asked about again')
  assert.ok(sent.some((one) => one.type === 'set-picture-text' && one.messageId === 'good1'))
  badId = null
})

test('one picture failing pass after pass does not pause the others', async () => {
  await pastPause()
  badId = 'alone'
  pending = [{ roomId: 'r', messageId: 'alone' }]
  await run()
  await run()
  await run()
  badId = null
  sent.length = 0
  pending = [{ roomId: 'r', messageId: 'next' }]
  await run()
  assert.ok(
    sent.some((one) => one.type === 'set-picture-text' && one.messageId === 'next'),
    'not paused'
  )
})

test('a missing model is asked less and less often, whatever wakes the reader', async () => {
  await pastPause()
  readyOk = false
  readies = 0
  pending = [{ roomId: 'r', messageId: 'nomodel' }]
  await run()
  assert.equal(readies, 1)
  for (let i = 0; i < 5; i++) await pictures.next()
  assert.equal(readies, 1, 'new pictures, a return to Capy: none asks before the wait is over')
  readyOk = true
  await pastPause()
})

test('a text the main worker did not take is sent again, not read again', async () => {
  await pastPause()
  storeFails = true
  sent.length = 0
  asked.length = 0
  pending = [{ roomId: 'r', messageId: 'unsent' }]
  await run()
  storeFails = false
  assert.equal(asked.length, 1)
  await pastPauseKeeping()
  await pastPauseKeeping()
  assert.equal(asked.length, 1, 'read once')
  const tries = sent.filter((one) => one.type === 'set-picture-text' && one.messageId === 'unsent')
  assert.equal(tries.length, 2, 'sent again once the worker can take it')
  assert.equal(tries.at(-1)?.text, 'Q4 plan /9j/1920x1440')
})

test('a store the worker refuses is not sent again, and holds nothing back', async () => {
  await pastPause()
  refuse = 'That is not a picture of this room'
  sent.length = 0
  pending = [{ roomId: 'r', messageId: 'gone' }]
  await run()
  refuse = false
  pending = [{ roomId: 'r', messageId: 'after' }]
  await run()
  const stores = sent.filter((one) => one.type === 'set-picture-text').map((one) => one.messageId)
  assert.deepEqual(stores, ['gone', 'after'])
})

test('Capy closing on two different pictures stops the reader, not the pictures', async () => {
  await pastPause()
  stored.ocrCrashes = {
    p1: { roomId: 'r', key: 'me', count: 1, at: Date.now() },
    p2: { roomId: 'r', key: 'me', count: 1, at: Date.now() }
  }
  sent.length = 0
  pending = [{ roomId: 'r', messageId: 'p3' }]
  await run()
  assert.equal(sent.length, 0, 'the reader stays off')
  stored.ocrCrashes = {}
})

test('a read that works ends the reader rule, but keeps the count of the picture that closed Capy', async () => {
  await pastPause()
  const day = 24 * 60 * 60 * 1000
  stored.ocrCrashes = { bad: { roomId: 'r', key: 'me', count: 1, at: Date.now() } }
  pending = [{ roomId: 'r', messageId: 'works' }]
  await run()
  assert.deepEqual(Object.keys(stored.ocrCrashes), ['bad'], 'its first closing still counts')
  stored.ocrCrashes.other = { roomId: 'r', key: 'me', count: 1, at: Date.now() - 1 }
  stored.ocrReadAt = { me: Date.now() }
  sent.length = 0
  pending = [{ roomId: 'r', messageId: 'still' }]
  await run()
  assert.ok(
    sent.some((one) => one.type === 'set-picture-text' && one.messageId === 'still'),
    'closings before a read that worked say nothing about the reader'
  )
  stored.ocrCrashes = {
    week: { roomId: 'r', key: 'me', count: 2, at: Date.now() - 8 * day }
  }
  sent.length = 0
  pending = [{ roomId: 'r', messageId: 'week' }]
  await run()
  assert.ok(
    sent.some(
      (one) => one.type === 'set-picture-text' && one.messageId === 'week' && one.text !== ''
    ),
    'a closing from last week is not counted'
  )
  stored.ocrCrashes = {}
})

test('a reader that closes Capy on every picture stops after two, launch after launch', async () => {
  await pastPause()
  // P closed Capy twice and was stored with no text; then Q closed it once
  stored.ocrCrashes = {
    p: { roomId: 'r', key: 'me', count: 2, at: Date.now() - 2, stored: true },
    q: { roomId: 'r', key: 'me', count: 1, at: Date.now() - 1 }
  }
  sent.length = 0
  pending = [{ roomId: 'r', messageId: 'q' }]
  await run()
  assert.equal(
    sent.length,
    0,
    'two different pictures closed it since the last good read: the reader stays off'
  )
  stored.ocrCrashes = {}
})

test('a get-picture-pending that fails is asked again later', async () => {
  await pastPause()
  pendingFails = true
  sent.length = 0
  await run()
  pendingFails = false
  pending = [{ roomId: 'r', messageId: 'again' }]
  await pastPauseKeeping()
  assert.ok(sent.some((one) => one.type === 'set-picture-text' && one.messageId === 'again'))
})

test('a reader that fails on picture after picture stops the pass and keeps them for later', async () => {
  await pastPause()
  // one read that works first, so no earlier failure counts toward the three
  pending = [{ roomId: 'r', messageId: 'ok3' }]
  await run()
  failing = true
  sent.length = 0
  asked.length = 0
  pending = ['f1', 'f2', 'f3', 'f4'].map((messageId) => ({ roomId: 'r', messageId }))
  await run()
  failing = false
  assert.equal(asked.length, 3, 'three in a row is the reader, not the pictures')
  assert.equal(sent.filter((one) => one.type === 'set-picture-text').length, 0)
})

// a red test before this one may leave its state behind
async function clean() {
  stored.ocrCrashes = {}
  stored.ocrHangs = {}
  lowPower = false
  other = false
  inCall = false
  hang = false
  hungOk?.({ t: 'image-read', text: '' })
  refuse = false
  readyOk = true
  verdict = 'fits'
  duringReady = () => {}
  await pastPause()
}

async function drain(done: Promise<unknown>) {
  let over = false
  done.finally(() => (over = true)).catch(() => {})
  for (let i = 0; i < 100 && !over; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    mock.timers.tick(pictures.WAIT.GAP_MS)
  }
}

async function settle(ticks: number) {
  for (let i = 0; i < ticks; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    mock.timers.tick(1000)
  }
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve))
}

test('a store in a room left since is refused, not sent again', async () => {
  await clean()
  refuse = 'Room not found'
  sent.length = 0
  pending = [{ roomId: 'left', messageId: 'left' }]
  await run()
  refuse = false
  pending = []
  await pastPauseKeeping()
  const stores = sent.filter((one) => one.type === 'set-picture-text').map((one) => one.messageId)
  assert.deepEqual(stores, ['left'])
})

test('a picture the reader hung on in two launches is stored with no text', async () => {
  await clean()
  // it hung once before Capy was closed
  stored.ocrHangs = { slow: { roomId: 'r', key: 'me', count: 1 } }
  hang = true
  asked.length = 0
  pending = [{ roomId: 'r', messageId: 'slow' }]
  const done = pictures.next()
  for (let i = 0; i < 200; i++) {
    await Promise.resolve()
    mock.timers.tick(1000)
  }
  await done
  hang = false
  assert.equal(stored.ocrHangs.slow.count, 2, 'counted where the next launch finds it')
  sent.length = 0
  await pastPause()
  // a read that works closes the streak the hang opened
  pending = [{ roomId: 'r', messageId: 'closes' }]
  await run()
  pending = []
  await run()
  sent.splice(
    0,
    sent.length,
    ...sent.filter((one) => one.type !== 'set-picture-text' || one.messageId === 'slow')
  )
  assert.deepEqual(
    sent.filter((one) => one.type === 'set-picture-text'),
    [{ type: 'set-picture-text', roomId: 'r', messageId: 'slow', text: '' }]
  )
  assert.equal(asked.length, 2, 'never read again, only the one that closes the streak')
  stored.ocrHangs = {}
})

test('the reader that stopped itself after two closings says so', async () => {
  await clean()
  stored.ocrCrashes = {
    p1: { roomId: 'r', key: 'me', count: 1, at: Date.now() },
    p2: { roomId: 'r', key: 'me', count: 1, at: Date.now() }
  }
  assert.equal(pictures.readerStopped(), true)
  stored.ocrCrashes = { p1: { roomId: 'r', key: 'me', count: 1, at: Date.now() } }
  assert.equal(pictures.readerStopped(), false, 'one closing may be anything')
  stored.ocrCrashes = {}
})

test('Low Power Mode and a busy model hold the reader: nothing wakes it to ask sooner', async () => {
  const asks = () => sent.filter((one) => one.type === 'get-picture-pending').length
  for (const holding of [() => (lowPower = true), () => (other = true)]) {
    await clean()
    holding()
    sent.length = 0
    pending = [{ roomId: 'r', messageId: 'held' }]
    await run()
    const before = asks()
    for (let i = 0; i < 3; i++) await pictures.next()
    assert.equal(asks(), before, 'not asked again before its wait is over')
    lowPower = false
    other = false
  }
  await clean()
})

test('the reader does not load docTR where it would not run', async () => {
  await clean()
  verdict = 'heavy'
  rooms = 0
  asked.length = 0
  pending = [{ roomId: 'r', messageId: 'heavy' }]
  await run()
  assert.equal(asked.length, 0)
  assert.equal(rooms, 0, 'no other model let go for it')
  verdict = 'fits'
  await pastPauseKeeping()
  assert.equal(asked.length, 1, 'read once it fits')
})

test('the reader setting filled in quietly is not taken for a new download', async () => {
  await clean()
  model = false
  for (const fn of notify) fn()
  // keepPick fills the setting in quietly, then any other setting changes
  model = true
  stored.ocrCrashes = { c: { roomId: 'r', key: 'me', count: 1, at: Date.now() } }
  for (const fn of notify) fn()
  assert.deepEqual(Object.keys(stored.ocrCrashes), ['c'], 'its closing still counts')
  stored.ocrCrashes = {}
})

test('the reader downloaded again starts afresh, though its setting never changed', async () => {
  await clean()
  readyOk = false
  readies = 0
  asked.length = 0
  pending = [{ roomId: 'r', messageId: 'redownload' }]
  await run()
  assert.equal(readies, 1, 'the model is gone: waits')
  stored.ocrCrashes = { c: { roomId: 'r', key: 'me', count: 1, at: Date.now() } }
  stored.ocrHangs = { h: { roomId: 'r', key: 'me', count: 1 } }
  aiState = { known: true, kinds: { ocr: { downloaded: [] } } }
  for (const fn of aiNotify) fn()
  readyOk = true
  aiState = { known: true, kinds: { ocr: { downloaded: ['OCR_DOCTR_RECOGNIZER'] } } }
  for (const fn of aiNotify) fn()
  assert.deepEqual(stored.ocrCrashes, {}, 'the closings were of the copy that went')
  assert.deepEqual(stored.ocrHangs, {}, 'and its hangs')
  await settle(15)
  assert.equal(asked.length, 1, 'read at once, not after the wait for a missing model')
})

test('a call lets go of the reader while its reading still counts as loading it', async () => {
  await clean()
  hang = true
  order.length = 0
  pending = [{ roomId: 'r', messageId: 'call2' }]
  const done = pictures.next()
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve))
  inCall = true
  started()
  assert.deepEqual(order, ['unload', 'give up'])
  hang = false
  inCall = false
  await drain(done)
})

test('a call that starts while the reader makes room fetches no picture', async () => {
  await clean()
  lastDownloaded = ''
  asked.length = 0
  duringReady = () => (inCall = true)
  pending = [{ roomId: 'r', messageId: 'ready-call' }]
  await run()
  duringReady = () => {}
  inCall = false
  assert.equal(lastDownloaded, '', 'nothing downloaded during the call')
  await run()
  assert.equal(asked.length, 1, 'read after it')
})

test('a picture that hangs twice in one launch counts once: the second may be the first one still running', async () => {
  await clean()
  hang = true
  for (let i = 0; i < 2; i++) {
    pending = [{ roomId: 'r', messageId: 'stuck' }]
    const done = pictures.next()
    for (let j = 0; j < 200; j++) {
      await Promise.resolve()
      mock.timers.tick(1000)
    }
    await done
    mock.timers.tick(11 * 60 * 1000)
  }
  hang = false
  assert.equal(stored.ocrHangs.stuck.count, 1)
})

test('a hang saved in a bad shape stops nothing', async () => {
  await clean()
  stored.ocrHangs = { odd: null }
  asked.length = 0
  pending = [{ roomId: 'r', messageId: 'shape' }]
  await run()
  assert.equal(asked.length, 1)
  stored.ocrHangs = {}
})

async function hangThrough(done: Promise<unknown>) {
  for (let i = 0; i < 400; i++) {
    await Promise.resolve()
    mock.timers.tick(1000)
  }
  await done
}

test('after a reading hangs, the reader waits for a new AI worker before it reads again', async () => {
  await clean()
  hangId = 'wedge'
  pending = [{ roomId: 'r', messageId: 'wedge' }]
  await hangThrough(pictures.next())
  hangId = null
  assert.equal(stuckNow, true)
  asked.length = 0
  pending = [{ roomId: 'r', messageId: 'behind' }]
  await pastPauseKeeping()
  mock.timers.tick(11 * 60 * 1000)
  await pastPauseKeeping()
  assert.equal(asked.length, 0, 'it would only queue behind the hung one')
  stuckNow = false
  await run()
  assert.equal(asked.length, 1)
})

test('a picture that hung once is tried after the others, and only this account’s hangs count', async () => {
  await clean()
  stored.ocrHangs = {
    late: { roomId: 'r', key: 'me', count: 1 },
    theirs: { roomId: 'r', key: 'them', count: 2 }
  }
  downloads.length = 0
  sent.length = 0
  pending = [
    { roomId: 'r', messageId: 'late' },
    { roomId: 'r', messageId: 'early' },
    { roomId: 'r', messageId: 'theirs' }
  ]
  await run()
  assert.ok(downloads[0].endsWith('/early'), downloads.join())
  assert.ok(
    sent.some((one) => one.type === 'set-picture-text' && one.messageId === 'theirs' && one.text),
    'read, not stored empty'
  )
  stored.ocrHangs = {}
})

test('a hang in a streak of failures is the reader’s: taken back', async () => {
  await clean()
  // one read that works first, so no earlier failure counts toward the three
  pending = [{ roomId: 'r', messageId: 'ok4' }]
  await run()
  badIds.add('s1')
  badIds.add('s2')
  hangId = 's3'
  pending = ['s1', 's2', 's3'].map((messageId) => ({ roomId: 'r', messageId }))
  await hangThrough(pictures.next())
  badIds.clear()
  hangId = null
  assert.equal(stored.ocrHangs.s3, undefined)
})

test('a job that starts while the reader makes room holds the reading', async () => {
  await clean()
  downloads.length = 0
  duringReady = () => (other = true)
  pending = [{ roomId: 'r', messageId: 'raced' }]
  await run()
  duringReady = () => {}
  other = false
  assert.deepEqual(downloads, [], 'not even downloaded')
})

test('a picture hung again with a new AI worker in the same launch still counts once', async () => {
  await clean()
  for (let i = 0; i < 2; i++) {
    hangId = 'again-hung'
    pending = [{ roomId: 'r', messageId: 'again-hung' }]
    await hangThrough(pictures.next())
    stuckNow = false
    mock.timers.tick(11 * 60 * 1000)
  }
  hangId = null
  assert.equal(stored.ocrHangs['again-hung'].count, 1)
})

test('a picture hung twice waits while a streak of failures may still take it back', async () => {
  await clean()
  stored.ocrHangs = { twice: { roomId: 'r', key: 'me', count: 1 } }
  hangId = 'twice'
  pending = [{ roomId: 'r', messageId: 'twice' }]
  await hangThrough(pictures.next())
  hangId = null
  sent.length = 0
  await pastPause()
  assert.equal(
    sent.filter((one) => one.type === 'set-picture-text').length,
    0,
    'not stored empty while the streak is open'
  )
  stored.ocrHangs = {}
})
