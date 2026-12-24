import { AppState, Image } from 'react-native'
import { Directory, File, Paths } from 'expo-file-system'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import * as bus from '../worker/bus'
import * as settings from '../store/settings'
import { getMe, subscribe as onMe } from '../store/me'
import { KEYS, holdOf, mayRun } from './models'
import * as device from './device'
import { snapshot, subscribe as onAi, verdictNow } from './state'
import {
  ask,
  giveUp,
  hold,
  isStuck,
  makeRoom,
  modelBusy,
  newId,
  onSimulator,
  present,
  release,
  setStuck,
  unloadSoon
} from './worklet'
import {
  afterCallBusy,
  inACall,
  onCallEnded,
  onCallStarted,
  subscribe as onAfterCall
} from './after-call'

// larger than the screen, so small words stay legible; the worker takes a JPEG of up to 1 MB
const SIDES = [1920, 1280]
const READ_MS = 2 * 60 * 1000
const DOWNLOAD_MS = 60 * 1000
// a reading that hangs can't be stopped in the worker: the next ones would only queue behind it
const PAUSE_MS = 10 * 60 * 1000
const MAX_BASE64 = Math.ceil((1024 * 1024) / 3) * 4
const QUALITIES = [0.85, 0.7, 0.5]
const MAX_TRIED = 500
// a picture that fails this often is one this phone can't read; this many failing in a row is the reader
const MAX_FAILS = 3
const BROKEN = 3
const MAX_BACKOFF = 30 * 60 * 1000
// decoded whole before it is made smaller: a camera original over this would not fit in memory
const MAX_PIXELS = 50 * 1000 * 1000
export const WAIT = { SETTLE_MS: 10000, GAP_MS: 2000, HOLD_MS: 60000 }

// on disk: a picture that closes Capy twice is stored with no text, so it can't close it at every launch
const READING = 'ocrReading'
const CRASHES = 'ocrCrashes'
const GOOD = 'ocrReadAt'
// a reading that hangs ties the reader up until Capy closes: twice on one picture, launch after launch, is the picture
const HANGS = 'ocrHangs'

const tried = new Set<string>()
const skipped = new Set<string>()
const fails = new Map<string, number>()
// a decode may fail once for memory: its tries are counted apart and spaced out
const undecoded = new Map<string, number>()
const unsent = new Map<string, { roomId: string; text: string; tries: number }>()
const notBefore = new Map<string, number>()
const streak = new Set<string>()
// the hangs counted in this launch, once a picture: the only ones a streak of failures may take back
const hungNow = new Set<string>()
let unready = 0
let running = false
let again = false
let simulator = false
let reading: string | null = null
let interrupted: string | null = null
const CALL = new Error('A call started')
let timer: ReturnType<typeof setTimeout> | null = null
let timerAt = 0
let pausedUntil = 0

// iOS stops Capy in the background: a time limit adds up only time on screen, or it would fire on return
function onScreenFor(ms: number, gone: () => void) {
  let used = 0
  let since: number | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  const on = () => {
    since = Date.now()
    timer = setTimeout(() => {
      used += Date.now() - (since ?? Date.now())
      if (used >= ms) return gone()
      on()
    }, ms - used)
  }
  const off = () => {
    if (since === null) return
    used += Date.now() - since
    since = null
    if (timer) clearTimeout(timer)
  }
  const watching = AppState.addEventListener('change', (next) => {
    if (next !== 'active') off()
    else if (since === null) on()
  })
  if (AppState.currentState === 'active') on()
  return () => {
    off()
    watching.remove()
  }
}

const idle = () => !inACall() && !afterCallBusy() && AppState.currentState === 'active'
// the reader runs only for someone who downloaded it, so no other launch starts the AI worklet for it
const wanted = () => !!settings.get(KEYS.ocr) && !readerStopped()

// two models may not fit in a phone's memory; heat and battery hold it as they hold the minutes
async function waitFor() {
  if (modelBusy()) return WAIT.SETTLE_MS
  if (holdOf(await device.power())) return WAIT.HOLD_MS
  return Math.max(0, pausedUntil - Date.now())
}

export function fitOf(width: number, height: number, side = SIDES[0]) {
  const scale = Math.min(1, side / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

export function isPicture(link: string) {
  const type = /[?&]type=([^&]*)/.exec(link)?.[1]
  try {
    return !!type && decodeURIComponent(type).startsWith('image/')
  } catch {
    return false
  }
}

// a sooner look replaces a later one; the waits that must hold are in pausedUntil
function later(ms = WAIT.SETTLE_MS) {
  if (!wanted() || (timer && timerAt <= Date.now() + ms)) return
  if (timer) clearTimeout(timer)
  timerAt = Date.now() + ms
  timer = setTimeout(() => {
    timer = null
    next().catch((err) => console.warn('picture text:', err?.message))
  }, ms)
}

export async function next() {
  if (running) {
    again = true
    return
  }
  if (simulator || !getMe() || !wanted() || !idle()) return
  // a reading that hung still holds the worker: the next ones would only queue behind it
  if (isStuck('ocr')) return later(WAIT.HOLD_MS)
  if (pausedUntil > Date.now()) return later(pausedUntil - Date.now())
  running = true
  again = false
  let held = false
  try {
    if (tried.size > MAX_TRIED) tried.clear()
    for (const [messageId, { roomId, text }] of unsent) {
      if ((await store(roomId, messageId, text)) === 'busy') return holdOff(WAIT.HOLD_MS)
    }
    await storeCrashed()
    const crashed = new Set([...crashedIds(), ...hungIds()])
    let pictures
    try {
      ;({ pictures } = await bus.request(
        {
          type: 'get-picture-pending',
          skip: [...tried, ...skipped, ...waiting(), ...unsent.keys(), ...crashed]
        },
        'picture-pending'
      ))
    } catch (err: any) {
      console.warn('picture text:', err?.message)
      return holdOff(WAIT.HOLD_MS)
    }
    const fresh = (Array.isArray(pictures) ? pictures : []).filter(
      (one: any) =>
        typeof one?.roomId === 'string' &&
        typeof one?.messageId === 'string' &&
        !tried.has(one.messageId) &&
        !skipped.has(one.messageId) &&
        !unsent.has(one.messageId) &&
        !crashed.has(one.messageId) &&
        (notBefore.get(one.messageId) ?? 0) <= Date.now()
    )
    // one that closed Capy or hung once is tried after the others, so a second time tells a reader from a picture
    const once = new Set([...mine().map(([id]) => id), ...hung().map(([id]) => id)])
    fresh.sort(
      (a: Picture, b: Picture) => Number(once.has(a.messageId)) - Number(once.has(b.messageId))
    )
    for (const picture of fresh) {
      if (!idle() || !getMe()) return
      const wait = await waitFor()
      if (wait > 0) return holdOff(wait)
      let link
      try {
        link = await linkOf(picture)
      } catch (err: any) {
        console.warn('picture text:', err?.message)
        failed(picture.messageId)
        return holdOff(WAIT.HOLD_MS)
      }
      // a picture served as anything else (HEIC, a manual download) is never stored empty, and not asked about again
      if (!link) {
        skipped.add(picture.messageId)
        continue
      }
      if (!held) {
        hold()
        held = true
      }
      if (await onSimulator()) {
        simulator = true
        return
      }
      if (!idle()) return
      if (modelBusy()) return holdOff(WAIT.SETTLE_MS)
      // the model may be gone though its setting stays, or not run here now: asked less and less often
      const here = await present('ocr')
      const verdict = here ? await verdictNow('ocr') : null
      if (!here || (verdict && !mayRun(verdict))) {
        return holdOff(Math.min(MAX_BACKOFF, WAIT.HOLD_MS * 2 ** unready++))
      }
      unready = 0
      await makeRoom('ocr')
      if (!idle()) return
      if (modelBusy()) return holdOff(WAIT.SETTLE_MS)
      try {
        if (await read(picture, link)) streak.clear()
      } catch (err: any) {
        console.warn('picture text:', err?.message)
        tried.delete(picture.messageId)
        failed(picture.messageId)
        streak.add(picture.messageId)
        // the reader, not these pictures: their failures are taken back
        if (streak.size >= BROKEN) {
          for (const id of streak) {
            fails.set(id, (fails.get(id) ?? 1) - 1)
            skipped.delete(id)
            takeBackHang(id)
          }
          streak.clear()
          return holdOff(PAUSE_MS)
        }
      }
      await new Promise((resolve) => setTimeout(resolve, WAIT.GAP_MS))
    }
    if (fresh.length > 0) return later(WAIT.GAP_MS)
    const soonest = Math.min(...[...notBefore.values()].filter((at) => at > Date.now()))
    if (Number.isFinite(soonest)) later(soonest - Date.now())
  } finally {
    if (held) release()
    running = false
    if (again) later(WAIT.GAP_MS)
  }
}

function holdOff(ms: number) {
  pausedUntil = Math.max(pausedUntil, Date.now() + ms)
  later(pausedUntil - Date.now())
}

function waiting() {
  const now = Date.now()
  return [...notBefore].filter(([, at]) => at > now).map(([id]) => id)
}

function failed(messageId: string) {
  const count = (fails.get(messageId) ?? 0) + 1
  fails.set(messageId, count)
  if (count >= MAX_FAILS) skipped.add(messageId)
}

// only the first picture of a message is read, as on the computer
async function linkOf({ roomId, messageId }: { roomId: string; messageId: string }) {
  const answer = await bus.request(
    { type: 'get-files', roomId, messageId },
    (reply) => reply.type === 'files' && reply.messageId === messageId
  )
  return (Array.isArray(answer.files) ? answer.files : [])
    .map((file: any) => file?.link)
    .find((one: unknown) => typeof one === 'string' && isPicture(one)) as string | undefined
}

function readText(image: string, picture: Picture) {
  const id = newId('ocr')
  reading = id
  const stop = onScreenFor(READ_MS, () => {
    holdOff(PAUSE_MS)
    setStuck('ocr')
    countHang(picture)
    giveUp(id, 'The text reading took too long')
  })
  return ask(id, { t: 'read-image', id, image })
    .catch((err) => {
      throw interrupted === id ? CALL : err
    })
    .finally(() => {
      stop()
      reading = null
      if (interrupted === id) interrupted = null
    })
}

async function read(picture: { roomId: string; messageId: string }, link: string) {
  const { messageId } = picture
  const me = getMe()?.key
  tried.add(messageId)
  let file
  try {
    file = await download(link, messageId)
  } catch (err: any) {
    console.warn('picture text:', err?.message)
    return false
  }
  mark(picture)
  try {
    return await decodeAndRead(picture, file, me)
  } finally {
    mark(null)
  }
}

async function decodeAndRead(
  { roomId, messageId }: { roomId: string; messageId: string },
  file: File,
  me: string | undefined
) {
  const image = await jpegOf(file)
  if (image === null) {
    const count = (undecoded.get(messageId) ?? 0) + 1
    undecoded.set(messageId, count)
    if (count < MAX_FAILS) {
      tried.delete(messageId)
      notBefore.set(messageId, Date.now() + PAUSE_MS)
      return false
    }
  }
  if (!idle() || modelBusy() || getMe()?.key !== me) {
    tried.delete(messageId)
    return false
  }
  let frame = null
  try {
    frame = image ? await readText(image, { roomId, messageId }) : null
  } catch (err) {
    if (err !== CALL) throw err
    tried.delete(messageId)
    return false
  }
  // a call let go of the reading already: a moment away from Capy (Control Center) throws nothing away
  if (getMe()?.key !== me) {
    tried.delete(messageId)
    return false
  }
  const text = typeof frame?.text === 'string' ? frame.text : ''
  mark(null)
  if ((await store(roomId, messageId, text)) === 'busy') holdOff(WAIT.HOLD_MS)
  if (frame !== null) forgive(messageId)
  return frame !== null
}

async function store(roomId: string, messageId: string, text: string) {
  try {
    await bus.request(
      { type: 'set-picture-text', roomId, messageId, text },
      (reply) => reply.type === 'picture-text' && reply.messageId === messageId
    )
    unsent.delete(messageId)
    return 'stored'
  } catch (err: any) {
    console.warn('picture text:', err?.message)
    // refused (the picture or its room is gone since): nothing to send again; a busy worker gets it again in a while
    const tries = (unsent.get(messageId)?.tries ?? 0) + 1
    if (
      /not a picture of this room|room not found/i.test(err?.message ?? '') ||
      tries >= MAX_FAILS
    ) {
      unsent.delete(messageId)
      return 'refused'
    }
    unsent.set(messageId, { roomId, text, tries })
    return 'busy'
  }
}

const folder = () => new Directory(Paths.cache, 'capy-read')

// a reading cut short (Capy closed, killed for memory) leaves a picture of a room behind: none outlives a session
function clearFolder() {
  try {
    const dir = folder()
    if (dir.exists) dir.delete()
  } catch (err: any) {
    console.warn('picture text:', err?.message)
  }
}

// a blob that never arrives (its sender went away) must not hold the reading
function download(link: string, name: string) {
  const dir = folder()
  dir.create({ intermediates: true, idempotent: true })
  const fetching = File.downloadFileAsync(link, new File(dir, name), { idempotent: true })
  let stop = () => {}
  const late = new Promise<never>((_, reject) => {
    stop = onScreenFor(DOWNLOAD_MS, () => {
      fetching.then(
        (file) => file.delete(),
        () => {}
      )
      reject(new Error('The picture did not download'))
    })
  })
  return Promise.race([fetching, late]).finally(() => stop())
}

// null for a picture this phone can't decode, too big to decode whole, or over 1 MB however small
async function jpegOf(file: File) {
  let source
  let whole
  try {
    const { width, height } = await sizeOf(file.uri)
    if (width * height > MAX_PIXELS) return null
    source = ImageManipulator.manipulate(file.uri)
    // decoded as it is shown, turned by its EXIF orientation, so its sides are the real ones
    whole = await source.renderAsync()
    for (const side of SIDES) {
      const context = ImageManipulator.manipulate(whole).resize(
        fitOf(whole.width, whole.height, side)
      )
      let image
      try {
        image = await context.renderAsync()
        for (const compress of QUALITIES) {
          const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress, base64: true })
          new File(saved.uri).delete()
          if (saved.base64 && saved.base64.length <= MAX_BASE64) return saved.base64
        }
      } finally {
        image?.release()
        context.release()
      }
    }
    return null
  } catch {
    return null
  } finally {
    whole?.release()
    source?.release()
    file.delete()
  }
}

// read from the file's header, not by decoding it
function sizeOf(uri: string) {
  return new Promise<{ width: number; height: number }>((resolve, reject) =>
    Image.getSize(uri, (width, height) => resolve({ width, height }), reject)
  )
}

type Picture = { roomId: string; messageId: string }
type Crash = { roomId: string; key: string; count: number; at: number; stored?: boolean }
// an old closing says nothing about the reader now
const CRASH_KEEP_MS = 7 * 24 * 60 * 60 * 1000
let current: Picture | null = null

function mark(picture: Picture | null) {
  current = picture
  saveMark()
}

// kept only while on screen: what ends Capy away from it (a swipe, iOS freeing memory) is not the picture's doing
function saveMark() {
  const next =
    current && AppState.currentState === 'active' ? { ...current, key: getMe()?.key ?? '' } : null
  if (JSON.stringify(settings.get(READING) ?? null) !== JSON.stringify(next)) {
    settings.set(READING, next, { quiet: true })
  }
}

function crashes(): Record<string, Crash> {
  const known = settings.get(CRASHES)
  if (!known || typeof known !== 'object') return {}
  return Object.fromEntries(
    Object.entries(known as Record<string, Crash>).filter(
      ([, crash]) => Date.now() - (crash?.at ?? 0) < CRASH_KEEP_MS
    )
  )
}

const mine = () => Object.entries(crashes()).filter(([, { key }]) => key === getMe()?.key)

// closed on two different pictures since the last read that worked: the reader fails here, and stops until
// the model is downloaded again
export const readerStopped = () => {
  const good = Number(settings.get(GOOD)?.[getMe()?.key ?? '']) || 0
  return mine().filter(([, { at }]) => at > good).length >= 2
}

const crashedIds = () =>
  mine()
    .filter(([, { count, stored }]) => count >= 2 && !stored)
    .map(([id]) => id)

// read to the end: the reader works, and this picture is not one that closes Capy
function forgive(messageId: string) {
  settings.set(GOOD, { ...settings.get(GOOD), [getMe()?.key ?? '']: Date.now() }, { quiet: true })
  const { [messageId]: gone, ...rest } = crashes()
  if (gone?.key === getMe()?.key) settings.set(CRASHES, rest, { quiet: true })
  const { [messageId]: hung, ...others } = hangs()
  if (hung?.key === getMe()?.key) settings.set(HANGS, others, { quiet: true })
}

type Hang = { roomId: string; key: string; count: number; stored?: boolean }

function hangs(): Record<string, Hang> {
  const known = settings.get(HANGS)
  if (!known || typeof known !== 'object') return {}
  return Object.fromEntries(
    Object.entries(known as Record<string, Hang>).filter(
      ([, hang]) => typeof hang?.count === 'number' && typeof hang.roomId === 'string'
    )
  )
}

const hung = () => Object.entries(hangs()).filter(([, { key }]) => key === getMe()?.key)

const hungIds = () =>
  hung()
    .filter(([, { count, stored }]) => count >= 2 && !stored)
    .map(([id]) => id)

function countHang({ roomId, messageId }: Picture) {
  if (hungNow.has(messageId)) return
  hungNow.add(messageId)
  const known = hangs()
  const key = getMe()?.key ?? ''
  const count = (known[messageId]?.key === key ? known[messageId].count : 0) + 1
  settings.set(HANGS, { ...known, [messageId]: { roomId, key, count } }, { quiet: true })
}

function takeBackHang(messageId: string) {
  if (!hungNow.delete(messageId)) return
  const known = hangs()
  const hung = known[messageId]
  if (!hung || hung.key !== getMe()?.key) return
  const { [messageId]: gone, ...rest } = known
  settings.set(
    HANGS,
    hung.count > 1 ? { ...rest, [messageId]: { ...hung, count: hung.count - 1 } } : rest,
    { quiet: true }
  )
}

// once may be anything, twice on one picture is the picture
function countCrash() {
  const crashed = settings.get(READING)
  if (typeof crashed?.messageId !== 'string' || typeof crashed?.roomId !== 'string') return
  const known = crashes()
  const { roomId, messageId, key = '' } = crashed
  const count = (known[messageId]?.count ?? 0) + 1
  settings.set(
    CRASHES,
    { ...known, [messageId]: { roomId, key, count, at: Date.now() } },
    { quiet: true }
  )
  settings.set(READING, null, { quiet: true })
}

// stored with no text but kept: a picture that closed Capy still counts against the reader, not for it, and
// one that hung is not read again
async function storeCrashed() {
  const known = crashes()
  for (const id of crashedIds()) {
    if ((await store(known[id].roomId, id, '')) === 'busy') continue
    settings.set(CRASHES, { ...crashes(), [id]: { ...known[id], stored: true } }, { quiet: true })
    skipped.add(id)
  }
  // a streak still open may yet take the hangs back as the reader's
  if (streak.size > 0) return
  const hung = hangs()
  for (const id of hungIds()) {
    if ((await store(hung[id].roomId, id, '')) === 'busy') continue
    settings.set(HANGS, { ...hangs(), [id]: { ...hung[id], stored: true } }, { quiet: true })
    skipped.add(id)
  }
}

let wired = false
export function wire() {
  if (wired) return
  wired = true
  clearFolder()
  countCrash()
  // downloaded again, after a removal or with its files gone and its setting kept: the reader starts afresh
  let here: boolean | null = null
  onAi(() => {
    const { known, kinds } = snapshot()
    if (!known) return
    const again = here === false && kinds.ocr.downloaded.length > 0
    here = kinds.ocr.downloaded.length > 0
    if (!again) return
    settings.set(CRASHES, {}, { quiet: true })
    settings.set(HANGS, {}, { quiet: true })
    unready = 0
    pausedUntil = 0
    if (timer) clearTimeout(timer)
    timer = null
    later()
  })
  // let go of while its reading still shows, so a reader that has not said it loaded goes too
  onCallStarted(() => {
    unloadSoon('ocr')
    if (reading) {
      interrupted = reading
      giveUp(reading, CALL.message)
    }
  })
  onCallEnded(() => later())
  onAfterCall(() => {
    if (!afterCallBusy()) later()
  })
  onMe(() => {
    if (getMe()) return later()
    tried.clear()
    skipped.clear()
    fails.clear()
    undecoded.clear()
    notBefore.clear()
    unsent.clear()
    streak.clear()
    pausedUntil = 0
    unready = 0
    if (timer) clearTimeout(timer)
    timer = null
    if (reading) {
      interrupted = reading
      giveUp(reading, CALL.message)
    }
    clearFolder()
  })
  bus.on((message) => {
    if (message.type === 'messages' && Array.isArray(message.messages)) {
      if (message.messages.some((one: any) => one?.files)) later()
    } else if (message.type === 'file-progress' && message.state === 'done') later()
  })
  AppState.addEventListener('change', (next) => {
    saveMark()
    if (next === 'active') later()
  })
  later()
}
