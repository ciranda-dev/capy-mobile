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
  value === 'asr' || value === 'llm' || value === 'embed' ? value : null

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
      if (modelJobs.size === 0) loadEnded()
      setKind(kind, { loaded: true, model: frame.model, percentage: null, waiting: false })
      client.settle('load:' + kind, frame)
      break
    case 'unloaded':
      if (!kind) return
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
      if (KINDS.some((each) => each !== 'embed' && kinds[each].model !== modelFor(each))) {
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

function coming() {
  const state = snapshot()
  return KINDS.some((kind) => state.kinds[kind].coming !== null) || state.nmtComing !== null
}

export async function stop() {
  await client.stop()
  if (!client.running()) await device.qvacCacheRemove()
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

export async function ready(kind: Kind) {
  if (!client.built()) return false
  if (!snapshot().known || !client.running()) await refresh()
  return hasModel(kind)
}

export function setInCall(on: boolean) {
  if (inCall === on) return
  inCall = on
  if (client.running()) client.send({ t: 'in-call', on })
}

export function cancel(id: string) {
  if (client.running()) client.send({ t: 'cancel', id })
}

export function unload(kind: Kind) {
  if (!client.running()) return Promise.resolve()
  return ask('unload:' + kind, { t: 'unload', kind }).then(() => undefined)
}

let lastApp = AppState.currentState
function letGo() {
  if (!client.running()) return
  for (const id of [...modelJobs]) cancel(id)
  for (const kind of ['llm', 'embed'] as Kind[]) {
    if (snapshot().kinds[kind].loaded) unload(kind).catch(() => {})
  }
  client.send({ t: 'unload', kind: 'image' })
}
AppState.addEventListener('change', (next) => {
  if (lastApp === 'active' && next !== 'active') letGo()
  lastApp = next
})
if (Platform.OS === 'ios') AppState.addEventListener('memoryWarning', letGo)
