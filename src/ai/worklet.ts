import { AppState, Platform } from 'react-native'
import * as client from './client'
import * as settings from '../store/settings'
import * as device from './device'
import { humanOf } from './errors'
import { KEYS, KINDS, MODELS, SMALL_CTX, ctxOf, type Kind } from './models'
import {
  downloaded,
  historyOf,
  language,
  lastReading,
  loadEnded,
  loading,
  measure,
  picked,
  remember,
  hasModel,
  set,
  setKind,
  snapshot,
  type NmtModel
} from './state'

export type Counts = { done: number; total: number }

const IDLE_MS = 60 * 1000
export const STATUS_WAIT = 30000

let nextId = 0
let users = 0
let idle: ReturnType<typeof setTimeout> | null = null
let inCall = false
export const progress = new Map<string, (percentage: number, counts: Counts | null) => void>()
export const deltas = new Map<string, (text: string) => void>()
export const modelJobs = new Set<string>()
// jobs getting their model ready: not modelJobs yet, as the load's own end is told by modelJobs emptying
export const starting = new Set<string>()
export const photoDownloads = new Set<(frame: client.Frame) => void>()

export function newId(prefix: string) {
  return prefix + ':' + ++nextId
}

export const homeReady: Promise<void> = device
  .aiHome()
  .then((home) => client.setHome(home))
  .then(() => {
    if (!client.running()) {
      return device.qvacCacheRemove()
    }
  })
  .then(() => {})
  .catch(() => {})

export async function ask(key: string, frame: client.Frame) {
  await homeReady
  return client.ask(key, frame)
}

export function modelFor(kind: Kind) {
  const coming = snapshot().kinds[kind].coming
  if (coming) return coming
  const stored = settings.get(KEYS[kind])
  return (
    picked(kind)?.id ||
    MODELS[kind].find((model) => model.id === stored)?.id ||
    MODELS[kind].find((model) => model.default)?.id ||
    MODELS[kind][0].id
  )
}

function keepPick() {
  for (const kind of KINDS) {
    const stored = settings.get(KEYS[kind])
    if (stored && MODELS[kind].some((model) => model.id === stored)) continue
    const model = picked(kind)
    if (model) settings.set(KEYS[kind], model.id, { quiet: true })
  }
}

export function configure() {
  const llm = modelFor('llm')
  client.send({
    t: 'config',
    asr: { model: modelFor('asr'), language: language() },
    llm: { model: llm, ctxSize: ctxOf(historyOf()[llm]) }
  })
}

export function pick(kind: Kind, id: string) {
  if (!downloaded(kind).includes(id)) return
  settings.set(KEYS[kind], id)
  if (client.running()) configure()
}

export function smallerContext() {
  const id = picked('llm')?.id
  if (!id || ctxOf(historyOf()[id]) === SMALL_CTX) return false
  remember(id, { ctx: SMALL_CTX })
  if (client.running()) configure()
  return true
}

client.onStarted(() => {
  stuck.clear()
  set({ known: false })
  configure()
  if (inCall) client.send({ t: 'in-call', on: true })
})

let lastLanguage = language()
let lastPicks = KINDS.map((kind) => settings.get(KEYS[kind])).join()
settings.subscribe(() => {
  const now = language()
  const picks = KINDS.map((kind) => settings.get(KEYS[kind])).join()
  if (now === lastLanguage && picks === lastPicks) return
  lastLanguage = now
  lastPicks = picks
  if (client.running()) configure()
})

const kindOf = (value: unknown): Kind | null =>
  KINDS.includes(value as Kind) ? (value as Kind) : null

const finite = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

client.on((frame) => {
  const state = snapshot()
  const kind = kindOf(frame.kind)
  switch (frame.t) {
    case 'progress':
      if (frame.kind === 'image') {
        for (const fn of photoDownloads) fn(frame)
        return
      }
      if (frame.kind === 'nmt') {
        if (frame.model && frame.model === state.nmtComing) {
          set({ nmtPercent: finite(frame.percentage) })
        }
        return
      }
      if (!kind) return
      setKind(kind, {
        percentage: finite(frame.percentage),
        bytes:
          finite(frame.downloaded) !== null && (finite(frame.total) ?? 0) > 0
            ? { downloaded: frame.downloaded, total: frame.total }
            : state.kinds[kind].bytes
      })
      break
    case 'waiting':
    case 'resumed':
      if (frame.kind === 'image') for (const fn of photoDownloads) fn(frame)
      else if (kind) setKind(kind, { waiting: frame.t === 'waiting' })
      break
    case 'loaded':
      if (frame.kind === 'nmt') {
        client.settle('load:nmt:' + frame.model, frame)
        return
      }
      if (!kind) return
      // a picture read loads docTR too: only the model being marked ends its mark
      if (modelJobs.size === 0 && loading() === frame.model) loadEnded()
      setKind(kind, { loaded: true, model: frame.model, percentage: null, waiting: false })
      client.settle('load:' + kind, frame)
      break
    case 'unloaded':
      if (!kind) return
      stuck.delete(kind)
      setKind(kind, { loaded: false })
      client.settle('unload:' + kind, frame)
      break
    case 'status': {
      const kinds = { ...state.kinds }
      for (const each of KINDS) {
        const entry = frame[each] && typeof frame[each] === 'object' ? frame[each] : {}
        const list = Array.isArray(entry.downloaded)
          ? entry.downloaded.filter((id: unknown) => typeof id === 'string')
          : []
        kinds[each] = {
          ...kinds[each],
          model: typeof entry.model === 'string' ? entry.model : kinds[each].model,
          loaded: entry.loaded === true,
          downloaded: list
        }
      }
      set({ kinds, known: true, unreachable: null })
      keepPick()
      // embed and ocr have one model each: there is nothing to pick between
      if (
        KINDS.some(
          (each) => each !== 'embed' && each !== 'ocr' && kinds[each].model !== modelFor(each)
        )
      ) {
        configure()
      }
      client.settle('status', frame)
      break
    }
    case 'nmt-status': {
      const models: Record<string, NmtModel> = { ...state.nmt }
      const given = frame.models && typeof frame.models === 'object' ? frame.models : {}
      for (const [name, value] of Object.entries<any>(given)) {
        if (value && typeof value === 'object') {
          models[name] = { size: finite(value.size) ?? 0, cached: value.cached === true }
        }
      }
      set({ nmt: models })
      client.settle('nmt-status', frame)
      break
    }
    case 'minutes-progress':
    case 'detect-progress':
    case 'ambient-progress': {
      const done = frame.done
      const total = frame.total
      const counts =
        Number.isInteger(done) &&
        Number.isInteger(total) &&
        total >= 1 &&
        done >= 0 &&
        done <= total
          ? { done, total }
          : null
      progress.get(frame.id)?.(finite(frame.percentage) ?? 0, counts)
      break
    }
    case 'photo-step':
      if (
        Number.isInteger(frame.step) &&
        Number.isInteger(frame.total) &&
        frame.step >= 0 &&
        frame.step <= frame.total
      ) {
        progress.get(frame.id)?.(0, {
          done: frame.step,
          total: frame.total
        })
      }
      break
    case 'answer-delta':
      if (typeof frame.text === 'string') deltas.get(frame.id)?.(frame.text)
      break
    case 'transcript':
    case 'minutes':
    case 'my-minutes':
    case 'detected':
    case 'chapters':
    case 'answer':
    case 'prepared':
    case 'missed-written':
    case 'follow-up-drafted':
    case 'indexed':
    case 'translated':
    case 'message-translated':
    case 'photo-fit':
    case 'photo-edited':
    case 'photo-deleted':
    case 'image-read':
      client.settle(frame.id, frame)
      break
    case 'error': {
      const said = humanOf(frame.message)
      if (said.noRoom) console.error('ai worklet:', frame.message)
      const flags: Partial<client.AiError> = { noRoom: said.noRoom }
      if (typeof frame.code === 'string') flags.code = frame.code
      if (Array.isArray(frame.models)) {
        flags.models = frame.models
          .filter((model: unknown) => typeof model === 'string')
          .slice(0, 4)
      }
      const cancelled = frame.cancelled === true
      if (frame.id !== undefined) client.fail(frame.id, said.message, cancelled, flags)
      else if (frame.kind === 'nmt' && typeof frame.model === 'string') {
        client.fail('load:nmt:' + frame.model, said.message, cancelled, flags)
      } else if (kind) {
        stuck.delete(kind)
        loadEnded()
        client.fail('load:' + kind, said.message, cancelled, flags)
        client.fail('unload:' + kind, said.message, cancelled, flags)
      } else console.error('ai worklet:', frame.message)
      break
    }
    case 'worker-error':
      console.error('ai worklet error:', frame.message)
      break
  }
})

// the asks that load or run a model besides modelJobs: a photo edit counts from its load, not its first step
const MODEL_ASKS = ['load:', 'unload:', 'photo:', 'nmt:', 'message:', 'asr:', 'speak:']

// a job that loads or runs a model: a status ask or one given up on holds nothing back
export function modelBusy(except?: Kind) {
  return (
    modelJobs.size > 0 ||
    starting.size > 0 ||
    coming(except) ||
    client.pendingKeys().some((key) => MODEL_ASKS.some((prefix) => key.startsWith(prefix)))
  )
}

const TURN_MS = 1000

// the reader's own download never loads beside a job that runs, nor takes its model: it waits its turn
export async function turnOf(kind: Kind, stopped: () => boolean) {
  for (;;) {
    if (stopped()) {
      throw Object.assign(new client.AiError('The download was cancelled.'), { cancelled: true })
    }
    if (!modelBusy(kind)) return
    await new Promise((resolve) => setTimeout(resolve, TURN_MS))
  }
}

// a reading in flight, or the reader's own download, loads it though it doesn't show as loaded yet
const there = (kind: Kind) =>
  snapshot().kinds[kind].loaded ||
  (kind === 'ocr' &&
    (snapshot().kinds.ocr.coming !== null ||
      client.pendingKeys().some((key) => key.startsWith('ocr:'))))

export function unloadSoon(kind: Kind) {
  if (there(kind)) letGoOf(kind)
}

// the photo, translation and voice models load only once the reader is gone, as llm and embed do
export function readerAside() {
  return there('ocr') ? letGoOf('ocr') : Promise.resolve()
}

export function hold() {
  users++
  if (idle) clearTimeout(idle)
  idle = null
}

export function release() {
  users = Math.max(0, users - 1)
  if (users > 0 || coming()) return
  if (idle) clearTimeout(idle)
  idle = setTimeout(() => {
    idle = null
    if (users === 0 && !coming() && client.pending() === 0) stop().catch(() => {})
  }, IDLE_MS)
}

function coming(except?: Kind) {
  const state = snapshot()
  return (
    KINDS.some((kind) => kind !== except && state.kinds[kind].coming !== null) ||
    state.nmtComing !== null
  )
}

export async function stop() {
  await client.stop()
  if (!client.running()) {
    stuck.clear()
    await device.qvacCacheRemove()
  }
  const kinds = { ...snapshot().kinds }
  for (const kind of KINDS) kinds[kind] = { ...kinds[kind], loaded: false }
  set({ kinds, known: false })
}

export function noModelError() {
  return Object.assign(new client.AiError('No model on this phone'), { noModel: true })
}

// QVAC runs no ggml model on a simulator: the first decode aborts in ggml and takes the app down
export async function onSimulator() {
  return (lastReading() ?? (await measure()))?.simulator === true
}

export function simulatorError() {
  return new client.AiError('A simulator: QVAC runs no notes model here, only on a phone.')
}

export function unavailableError() {
  return Object.assign(new client.AiError('The AI is not in this build'), { unavailable: true })
}

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new client.AiError('The AI stopped answering.')), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      }
    )
  })
}

export async function refresh() {
  if (!client.built()) return snapshot()
  hold()
  try {
    await withTimeout(ask('status', { t: 'status' }), STATUS_WAIT)
  } catch (err: any) {
    set({ unreachable: String(err?.message ?? err) })
  } finally {
    release()
  }
  return snapshot()
}

// a check only: it makes no room, so a screen asking lets go of no model
export async function present(kind: Kind) {
  if (!client.built()) return false
  if (!snapshot().known || !client.running()) await refresh()
  return hasModel(kind)
}

export async function ready(kind: Kind) {
  if (!(await present(kind))) return false
  await makeRoom(kind)
  return true
}

// the picture reader and llm, embed or asr never stay loaded together: both may not fit in a phone's memory.
// A call's transcription is never let go for the reader, nor waits behind a read the worker can't stop
// own: the caller's own download, which counts as coming and so as a job; it waits for the reader to go, asr too
export async function makeRoom(kind: Kind, own = false) {
  const others: Kind[] =
    kind === 'ocr'
      ? ['llm', 'embed', ...(inCall ? [] : (['asr'] as Kind[]))]
      : ['llm', 'embed', 'asr'].includes(kind)
        ? ['ocr']
        : []
  // the reader never takes a model from a job that runs: it waits its turn instead
  if (kind === 'ocr' && !own && modelBusy()) return
  const going = others.filter(there).map(letGoOf)
  if (kind !== 'asr' || own) await Promise.all(going)
}

// an unload waits behind its kind's job in the worker, and a picture read may never end; one already on
// its way is waited for, not asked twice
const letting = new Map<Kind, Promise<void>>()
// a job the worker can't stop holds its kind until it says it unloaded or a new worker starts: asking again
// would only wait again
const stuck = new Set<Kind>()

// told to unload anyway, behind the job, with nothing left waiting: its 'unloaded' frame clears the mark
export function setStuck(kind: Kind) {
  stuck.add(kind)
  if (client.running()) client.send({ t: 'unload', kind })
}

export const isStuck = (kind: Kind) => stuck.has(kind)

function letGoOf(kind: Kind) {
  const already = letting.get(kind)
  if (already) return already
  if (stuck.has(kind)) return Promise.resolve()
  const going = (async () => {
    const timer = setTimeout(() => {
      // a download loading it is slow, not stuck
      if (!snapshot().kinds[kind].coming) stuck.add(kind)
      client.fail('unload:' + kind, 'The model is still busy', true)
    }, UNLOAD_WAIT)
    await unload(kind).catch(() => {})
    clearTimeout(timer)
  })()
  letting.set(kind, going)
  going.finally(() => letting.delete(kind))
  return going
}

export function setInCall(on: boolean) {
  if (inCall === on) return
  inCall = on
  if (client.running()) client.send({ t: 'in-call', on })
}

export function cancel(id: string) {
  if (client.running()) client.send({ t: 'cancel', id })
}

// a job the worker can't stop is let go of here, so nothing waits behind it
const UNLOAD_WAIT = 10000

export function giveUp(id: string, message: string) {
  cancel(id)
  client.fail(id, message, true)
}

export function unload(kind: Kind) {
  if (!client.running()) return Promise.resolve()
  return ask('unload:' + kind, { t: 'unload', kind }).then(() => undefined)
}

let lastApp = AppState.currentState
function letGo() {
  if (!client.running()) return
  for (const id of [...modelJobs]) cancel(id)
  for (const kind of ['llm', 'embed', 'ocr'] as Kind[]) {
    if (there(kind)) letGoOf(kind)
  }
  client.send({ t: 'unload', kind: 'image' })
}
AppState.addEventListener('change', (next) => {
  if (lastApp === 'active' && next !== 'active') letGo()
  lastApp = next
})
if (Platform.OS === 'ios') AppState.addEventListener('memoryWarning', letGo)
