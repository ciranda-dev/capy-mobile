/* global __DEV__ */
// On-device AI on the phone (README.md), the desktop's renderer/js/ai.js for what a phone does: in
// the AI worklet (client.ts, the desktop's own workers/qvac.js), Whisper Tiny, Base or Small turns
// your voice into text in a call (transcriber.ts) and a voice message on request, and after a call
// an LLM (Llama 3.2 1B, Qwen3 1.7B or Qwen3 4B, a 4,096-token context) writes your minutes, finds
// the decisions, tasks and questions to add, and the chapters (after-call.ts); EmbeddingGemma and
// the LLM answer questions about a room's calls (Search & ask), and Bergamot translates captions
// and, on a tap, a message's text (1.0.21).
// Which models fit this phone is models.ts's rule over what device.ts reads of it. The rules a phone
// keeps: nothing downloads without a tap (download() is Settings' only), no LLM job while a call is
// on (setInCall: the worklet refuses them and lets the model go), and none while Capy is in the
// background (iOS frees a big app there first): those running stop, and come back after.
import { AppState, Platform } from 'react-native'
import { useSyncExternalStore } from 'react'
import { Directory } from 'expo-file-system'
import * as client from './client'
import * as settings from '../store/settings'
import * as bus from '../worker/bus'
import { getRoom } from '../store/rooms'
import { createTranscriber, type Segment } from './transcriber'
import { LANGUAGES, whisperLanguage } from './speech'
import { base64Of, RATE, toWhisper } from './pcm'
import * as device from './device'
import { humanOf } from './errors'
import {
  CTX,
  KEYS,
  KINDS,
  MODELS,
  SMALL_CTX,
  ctxOf,
  modelById,
  pickedOf,
  sizeOf,
  verdictOf,
  type History,
  type Kind,
  type Model
} from './models'

import { lang } from '../i18n'

export type { Segment } from './transcriber'
export { LANGUAGES } from './speech'
export type { Kind, Model, Verdict, Device, Power } from './models'
export { AiError } from './client'
export {
  MODELS,
  KEYS,
  CTX,
  sizeOf,
  modelById,
  verdictOf,
  diskOf,
  recommendedOf,
  budgetOf,
  holdOf,
  roomNow
} from './models'

// Whisper Base, the default transcription model (what the phone ran alone before 0.0.2)
export const MODEL = {
  id: 'WHISPER_BASE_Q8_0',
  name: 'Whisper Base',
  label: 'Standard',
  note: 'Fast, and good for most calls',
  tongues: 'About 100 languages',
  size: 82e6
}

export type KindState = {
  model: string | null // the one the worklet was last given
  loaded: boolean // that one is in memory
  downloaded: string[] // the ids of this kind on the phone, all of each
  coming: string | null // the one downloading now
  percentage: number | null // 0-100 while it downloads (or loads)
  bytes: { downloaded: number; total: number } | null
  waiting: boolean // 20 s without a byte: still looking for a source (10.19)
  error: string | null // the last download's, the worker's own sentence
  failed: string | null // the model whose download didn't come
}

export type NmtModel = { size: number; cached: boolean }

export type AiState = {
  available: boolean // this build has the AI worklet (npm run bundle:qvac)
  known: boolean // a status came since the worklet started
  unreachable: string | null // the worklet didn't answer a status
  kinds: Record<Kind, KindState>
  nmt: Record<string, NmtModel> // Bergamot models asked about, by constant
  nmtComing: string | null
  nmtPercent: number | null
  nmtError: { model: string; message: string } | null
  history: Record<string, History> // what this phone saw of each
}

// The old shape of one model's state (the call, the chat and Settings before 0.0.2 read it):
// the transcription model in use
export type ModelState = {
  state: 'unknown' | 'none' | 'downloading' | 'here' | 'loaded'
  loading: boolean
  available: boolean
  percentage: number | null
  downloaded: number | null
  total: number | null
  waiting: boolean
  error: string | null
  memory: number | null
}

const IDLE_MS = 60 * 1000 // the worklet goes this long after the last thing that needed it
const STATUS_WAIT = 30000 // ms a status may take: the first one imports QVAC's engine
const PIECE_S = 25 // a voice message goes to Whisper in pieces of this many seconds (30 at most)
const LOADING = 'aiLoading' // { id, at } while a model loads (Capy closed: it stays)
const HISTORY = 'aiHistory'

const emptyKind = (): KindState => ({
  model: null,
  loaded: false,
  downloaded: [],
  coming: null,
  percentage: null,
  bytes: null,
  waiting: false,
  error: null,
  failed: null
})

let state: AiState = {
  available: client.built(),
  known: false,
  unreachable: null,
  kinds: { asr: emptyKind(), llm: emptyKind(), embed: emptyKind() },
  nmt: {},
  nmtComing: null,
  nmtPercent: null,
  nmtError: null,
  history: historyOf()
}
let legacy: ModelState = legacyOf()
let nextId = 0
let users = 0 // jobs and call transcripts that need the worklet now
let idle: ReturnType<typeof setTimeout> | null = null
let inCall = false
const listeners = new Set<() => void>()
const progress = new Map<string, (percentage: number, counts: Counts | null) => void>()
const deltas = new Map<string, (text: string) => void>()
const modelJobs = new Set<string>() // ids of the LLM and embedding jobs asked and not answered
type Counts = { done: number; total: number }

// A model that was loading when Capy last closed: iOS ends an app that takes more than it may. It
// goes into the error log too (redacted, on this phone only), for a bug report (0.0.4 item 18)
;(() => {
  const loading = settings.get(LOADING)
  if (loading && typeof loading.id === 'string') {
    remember(loading.id, { closed: true })
    settings.set(LOADING, null, { quiet: true })
    try {
      require('../screens/settings/errors').capture({
        source: 'worker',
        at: Number.isFinite(loading.at) ? loading.at : undefined,
        message: `Capy closed while the AI model ${loading.id.slice(0, 60)} loaded or ran`
      })
    } catch {}
  }
})()

function historyOf(): AiState['history'] {
  const value = settings.get(HISTORY)
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function remember(id: string, mark: History) {
  const all = historyOf()
  const next = { ...all, [id]: { ...all[id], ...mark } }
  // a model that ran after Capy closed loading it was the phone's moment, not the model's
  if (mark.ran) delete next[id].closed
  settings.set(HISTORY, next, { quiet: true })
  if (typeof state !== 'undefined') set({ history: next })
}

// "Try again" after Capy closed: the mark goes, and the next load decides
export function forgetClosed(id: string) {
  const all = historyOf()
  if (!all[id]?.closed) return
  const next = { ...all, [id]: { ...all[id] } }
  delete next[id].closed
  settings.set(HISTORY, next, { quiet: true })
  set({ history: next })
}

function set(next: Partial<AiState>) {
  state = { ...state, ...next }
  legacy = legacyOf()
  for (const fn of [...listeners]) fn()
}

function setKind(kind: Kind, next: Partial<KindState>) {
  set({ kinds: { ...state.kinds, [kind]: { ...state.kinds[kind], ...next } } })
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function snapshot() {
  return state
}

export function useAi(): AiState {
  return useSyncExternalStore(subscribe, snapshot)
}

// ---- Which model of a kind is in use

export function downloaded(kind: Kind) {
  return state.kinds[kind].downloaded
}

export function picked(kind: Kind): Model | null {
  return pickedOf(kind, downloaded(kind), settings.get(KEYS[kind]))
}

export function hasModel(kind: Kind) {
  return !!picked(kind)
}

export function pick(kind: Kind, id: string) {
  if (!downloaded(kind).includes(id)) return
  settings.set(KEYS[kind], id)
  if (client.running()) configure()
}

// The model the worklet is given for a kind: the one coming while it downloads, else the one in use,
// else the one in the settings, else the default (it loads only what something asks for)
function modelFor(kind: Kind) {
  const coming = state.kinds[kind].coming
  if (coming) return coming
  const stored = settings.get(KEYS[kind])
  return (
    picked(kind)?.id ||
    MODELS[kind].find((model) => model.id === stored)?.id ||
    MODELS[kind].find((model) => model.default)?.id ||
    MODELS[kind][0].id
  )
}

// The first model of a kind that comes is the one picked (the desktop's 10.20); a stored pick stays
function keepPick() {
  for (const kind of KINDS) {
    const stored = settings.get(KEYS[kind])
    if (stored && MODELS[kind].some((model) => model.id === stored)) continue
    const model = picked(kind)
    if (model) settings.set(KEYS[kind], model.id, { quiet: true })
  }
}

// ---- "Transcribe my voice": opt-in on a phone (the desktop's 'transcribe' key, there on by default)

export function transcribing() {
  return settings.get('transcribe') === true
}

export function setTranscribing(on: boolean) {
  settings.set('transcribe', on)
}

export function useTranscribing() {
  return useSyncExternalStore(settings.subscribe, transcribing)
}

// Whisper's language (0.0.3, item 14): the one you speak, picked in Settings → Notes & AI (the
// desktop's 'speechLanguage': a Whisper code, or 'auto'), else the app's own language (speech.ts)
export function language() {
  return whisperLanguage(settings.get('speechLanguage'), lang)
}

export function useSpeechLanguage() {
  return useSyncExternalStore(settings.subscribe, () => language())
}

export function setSpeechLanguage(id: string) {
  if (LANGUAGES.some((item) => item.id === id)) settings.set('speechLanguage', id)
}

// ---- The worklet

// QVAC's home (device.ts) before the worklet first starts: out of the backups, and on Android the
// models an earlier Capy kept in the backed-up files moved there once
const homeReady: Promise<void> = device
  .aiHome()
  .then((home) => client.setHome(home))
  .then(() => {
    // what an earlier run's downloads left in QVAC's registry store goes before it starts again
    if (!client.running()) {
      return device.qvacCacheRemove()
    }
  })
  .then(() => {})
  .catch(() => {})

// The LLM's context is the phone's 4,096 tokens, or 2,048 for a model whose 4,096 couldn't get their
// memory here (0.0.4 item 18, smallerContext)
function configure() {
  const llm = modelFor('llm')
  client.send({
    t: 'config',
    asr: { model: modelFor('asr'), language: language() },
    llm: { model: llm, ctxSize: ctxOf(historyOf()[llm]) }
  })
}

// The LLM in use loads with the smaller context from now on (its 4,096 tokens ran out of memory on
// this phone); false when it already did, so there is nothing smaller to try
export function smallerContext() {
  const id = picked('llm')?.id
  if (!id || ctxOf(historyOf()[id]) === SMALL_CTX) return false
  remember(id, { ctx: SMALL_CTX })
  if (client.running()) configure()
  return true
}

// Whether a kind may have a model on this phone, from what the settings keep (a model is picked
// once one is here, and the pick goes with the last one removed): no worklet is started to ask, so a
// phone that never downloaded one never starts the AI's engine at all (0.0.4 item 19)
export function mayHave(kind: Kind) {
  const stored = settings.get(KEYS[kind])
  return typeof stored === 'string' && MODELS[kind].some((model) => model.id === stored)
}

// The verdict for the model of a kind in use, from this phone's measure now (models.ts): what
// after-call.ts asks before it runs one by itself
export async function verdictNow(kind: Kind) {
  const model = picked(kind)
  if (!model) return null
  const now = (await measure().catch(() => null)) ?? reading
  const all = historyOf()
  return verdictOf(model, now, all[model.id], all)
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
  const kind = kindOf(frame.kind)
  switch (frame.t) {
    case 'progress':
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
      if (kind) setKind(kind, { waiting: frame.t === 'waiting' })
      break
    case 'loaded':
      if (frame.kind === 'nmt') {
        client.settle('load:nmt:' + frame.model, frame)
        return
      }
      if (!kind) return
      // a job's mark stays until the job is over: Capy can be closed while it runs, not only loads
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
      // the worklet follows the pick: the model in use is the one that is here (the desktop's 10.20)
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
    case 'week-summarized':
    case 'indexed':
    case 'translated':
    case 'message-translated':
      client.settle(frame.id, frame)
      break
    case 'error': {
      // 0.0.4 item 18: what the engine says of memory never reaches a person (errors.ts); the
      // engine's own words stay in the log
      const said = humanOf(frame.message)
      if (said.noRoom) console.error('ai worklet:', frame.message)
      const flags: Partial<client.AiError> = { noRoom: said.noRoom }
      // 1.0.21: a message's translation says what stood in the way, and the models it needs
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

// Something needs the worklet now; it goes IDLE_MS after the last one is done
function hold() {
  users++
  if (idle) clearTimeout(idle)
  idle = null
}

function release() {
  users = Math.max(0, users - 1)
  if (users > 0 || coming()) return
  if (idle) clearTimeout(idle)
  idle = setTimeout(() => {
    idle = null
    if (users === 0 && !coming() && client.pending() === 0) stop().catch(() => {})
  }, IDLE_MS)
}

function coming() {
  return KINDS.some((kind) => state.kinds[kind].coming !== null) || state.nmtComing !== null
}

function noModelError() {
  return Object.assign(new client.AiError('No model on this phone'), { noModel: true })
}

// QVAC runs no LLM or embedding model on a simulator ("A physical device is required", its system
// requirements): the model loads, then its first decode aborts in ggml and takes the app down
// (seen on the iOS simulator with Llama 3.2 1B). A dev build says so instead of crashing
async function onSimulator() {
  return (reading ?? (await measure()))?.simulator === true
}

function simulatorError() {
  return new client.AiError('A simulator: QVAC runs no notes model here, only on a phone.')
}

function unavailableError() {
  return Object.assign(new client.AiError('The AI is not in this build'), { unavailable: true })
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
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

async function ask(key: string, frame: client.Frame) {
  await homeReady
  return client.ask(key, frame)
}

// The phone's measure, read again (the Settings page asks it each time it shows)
let reading: device.Reading | null = null
export async function measure() {
  reading = await device.read()
  for (const fn of [...listeners]) fn()
  return reading
}

export function lastReading() {
  return reading
}

// What is on this phone, asked of the worklet (which it starts)
export async function refresh(): Promise<AiState> {
  if (!client.built()) return state
  hold()
  try {
    await withTimeout(ask('status', { t: 'status' }), STATUS_WAIT)
  } catch (err: any) {
    set({ unreachable: String(err?.message ?? err) })
  } finally {
    release()
  }
  return state
}

// Whether a kind has a model on this phone (asking, the first time)
export async function ready(kind: Kind) {
  if (!client.built()) return false
  if (!state.known || !client.running()) await refresh()
  return hasModel(kind)
}

// A model is going into memory: if Capy closes before it's in, the next start knows it
function loadBegan(id: string) {
  settings.set(LOADING, { id, at: Date.now() }, { quiet: true })
}

function loadEnded() {
  if (settings.get(LOADING)) settings.set(LOADING, null, { quiet: true })
}

// ---- Settings → Notes & AI

// Downloads one model (QVAC's registry, once) and loads it; an LLM or the embedding model is let go
// of again at once (it waits on the disk until a call ends). Nothing else ever starts a download
export async function download(kind: Kind = 'asr', id: string = modelFor(kind)) {
  if (!client.built()) throw unavailableError()
  const model = MODELS[kind].find((entry) => entry.id === id)
  if (!model) throw new client.AiError('Capy does not offer that model')
  if (state.kinds[kind].coming) return
  hold()
  setKind(kind, {
    coming: id,
    percentage: 0,
    bytes: null,
    waiting: false,
    error: null,
    failed: null
  })
  forgetClosed(id)
  try {
    configure()
    loadBegan(id)
    await ask('load:' + kind, { t: 'load', kind })
    if (kind !== 'asr') await ask('unload:' + kind, { t: 'unload', kind }).catch(() => null)
    setKind(kind, { coming: null, percentage: null, waiting: false })
    if (!settings.get(KEYS[kind])) settings.set(KEYS[kind], id)
  } catch (err: any) {
    loadEnded()
    setKind(kind, {
      coming: null,
      percentage: null,
      waiting: false,
      error: err?.cancelled ? null : String(err?.message ?? err),
      failed: err?.cancelled ? null : id
    })
    throw err
  } finally {
    configure()
    keepHomeOut()
    release()
  }
  await refresh()
}

// Stops a download where it is: the worklet cancels QVAC's request, and what came is deleted
export function cancelDownload(kind: Kind = 'asr') {
  if (client.running()) client.send({ t: 'cancel-load', kind })
}

// The desktop's rule before 0.0.2, kept for old callers: nothing says a phone's model is too big
export function tooBig() {
  return false
}

// Removes one model from this phone (the file goes, and its space with it)
export async function remove(kind: Kind = 'asr', id: string | null = picked(kind)?.id ?? null) {
  if (!client.built() || !id) return
  hold()
  try {
    await withTimeout(ask('status', { t: 'delete', kind, model: id }), STATUS_WAIT)
    if (settings.get(KEYS[kind]) === id) settings.set(KEYS[kind], null)
    if (kind === 'asr' && !hasModel('asr')) setTranscribing(false)
  } finally {
    release()
  }
}

// Every model off this phone: the worklet lets them go and stops, then QVAC's whole folder goes
// (the models, its registry store, its cache), so the space comes back whole
export async function removeAll() {
  if (!client.built()) return
  await homeReady
  await stop()
  // a worklet that didn't let go is never pulled out from under (README.md)
  if (client.running()) throw new client.AiError('The AI stopped answering.')
  if (!(await device.qvacRemove())) {
    try {
      const folder = new Directory('file://' + client.homeDir() + '/.qvac')
      if (folder.exists) folder.delete()
    } catch (err) {
      console.error('ai: remove all', err)
      throw err
    }
  }
  for (const kind of KINDS) if (settings.get(KEYS[kind])) settings.set(KEYS[kind], null)
  setTranscribing(false)
  set({
    kinds: { asr: emptyKind(), llm: emptyKind(), embed: emptyKind() },
    nmt: {},
    known: false
  })
  await refresh()
}

function keepHomeOut() {
  device.keepOutOfBackups(client.homeDir() + '/.qvac')
}

// The bytes QVAC's folder takes on this phone (Settings' line), null when it can't be read
export async function used(): Promise<number | null> {
  await homeReady
  const measured = await device.qvacSize()
  if (measured !== null) return measured
  try {
    const folder = new Directory('file://' + client.homeDir() + '/.qvac')
    if (!folder.exists) return 0
    const size = folder.size
    return typeof size === 'number' && Number.isFinite(size) ? size : null
  } catch {
    return null
  }
}

// ---- Caption translation (8.3): Bergamot models, one tap each

// Whether each of these Bergamot models is on the phone, and its size
export async function nmtStatus(models: string[]) {
  if (!client.built() || models.length === 0) return state.nmt
  hold()
  try {
    await withTimeout(ask('nmt-status', { t: 'nmt-status', models }), STATUS_WAIT)
  } catch {
  } finally {
    release()
  }
  return state.nmt
}

export async function nmtDownload(model: string) {
  if (!client.built()) throw unavailableError()
  if (state.nmtComing) return
  hold()
  set({ nmtComing: model, nmtPercent: 0, nmtError: null })
  try {
    await ask('load:nmt:' + model, { t: 'nmt-load', model })
    set({ nmtComing: null, nmtPercent: null })
  } catch (err: any) {
    set({
      nmtComing: null,
      nmtPercent: null,
      nmtError: err?.cancelled ? null : { model, message: String(err?.message ?? err) }
    })
    throw err
  } finally {
    keepHomeOut()
    release()
  }
  await nmtStatus([model])
}

export function cancelNmt() {
  if (client.running()) client.send({ t: 'cancel-load', kind: 'nmt' })
}

export async function nmtRemove(model: string) {
  if (!client.built()) return
  hold()
  try {
    await withTimeout(ask('nmt-status', { t: 'nmt-delete', model }), STATUS_WAIT)
  } finally {
    release()
  }
}

// One caption line into `to`, with the Bergamot models on this phone: { text, from, to, via }, via
// null when it came back as it was (no model for it here: nothing downloads by itself)
export async function translate(text: string, { from = '', to }: { from?: string; to: string }) {
  hold()
  try {
    const id = 'nmt:' + ++nextId
    return await ask(id, { t: 'translate', id, text, from, to })
  } finally {
    release()
  }
}

// A message's text into `to` (1.0.21, item 4: Translate in a message's actions), with the Bergamot
// models on this phone only (never the LLM, never a download of its own: nmtDownload, from
// Settings, is that), its code and links kept as typed. `secure` is the room's: the worklet refuses
// anything but false (a secure room has no AI). Resolves with { text, from, to, via, models }, via
// null when it already was in `to`; rejects with an AiError whose `code` says why ('empty',
// 'language', 'no-pair', 'no-model' with `models`). Nothing of it is kept, here or there
export function translateMessage(
  text: string,
  {
    to,
    from = '',
    secure,
    mentions = []
  }: { to: string; from?: string; secure: boolean; mentions?: { start: number; end: number }[] }
) {
  const id = 'message:' + ++nextId
  hold()
  const frame: client.Frame = { t: 'translate-message', id, text, to, secure: secure !== false }
  if (from) frame.from = from
  // the people it mentions go through as typed, never to the model (capy-worker translate.js)
  if (mentions.length > 0) frame.mentions = mentions.map(({ start, end }) => ({ start, end }))
  const promise = ask(id, frame).finally(release)
  return {
    promise,
    cancel() {
      if (client.running()) client.send({ t: 'cancel', id })
    }
  }
}

// ---- A call is on: no LLM or embedding job, and the model is let go of (the worklet does both)

export function setInCall(on: boolean) {
  if (inCall === on) return
  inCall = on
  if (client.running()) client.send({ t: 'in-call', on })
}

export function isInCall() {
  return inCall
}

// ---- The LLM's jobs (after a call, and what you ask for outside one)

type Job<T> = { promise: Promise<T>; cancel: () => void }

function job<T = client.Frame>(
  prefix: string,
  kind: Kind,
  frame: client.Frame,
  {
    onProgress,
    onDelta,
    needs = true
  }: {
    onProgress?: (percentage: number, counts: Counts | null) => void
    onDelta?: (text: string) => void
    needs?: boolean // false: what this phone kept, which needs no model
  } = {}
): Job<T> {
  const id = prefix + ':' + ++nextId
  const promise = (async () => {
    if (!client.built()) throw unavailableError()
    if (needs && !(await ready(kind))) throw noModelError()
    if (needs && (await onSimulator())) throw simulatorError()
    hold()
    if (onProgress) progress.set(id, onProgress)
    if (onDelta) deltas.set(id, onDelta)
    if (needs) modelJobs.add(id)
    const model = picked(kind)?.id
    if (needs && model && !state.kinds[kind].loaded) loadBegan(model)
    try {
      const answer = (await ask(id, { ...frame, id })) as T
      if (needs && model) remember(model, { ran: true })
      return answer
    } finally {
      if (needs) loadEnded()
      modelJobs.delete(id)
      progress.delete(id)
      deltas.delete(id)
      release()
    }
  })()
  return { promise, cancel: () => cancel(id) }
}

function cancel(id: string) {
  if (client.running()) client.send({ t: 'cancel', id })
}

// Your minutes of a call: transcript [{ name, startMs, text }], people: names; kept as yours on this
// phone with space ('<identity key>/<room id>') and callId. Resolves { minutes, model, at }
export function writeMinutes(
  transcript: { name: string; startMs: number; endMs?: number; text: string }[],
  people: string[],
  {
    agenda = [],
    space,
    callId,
    onProgress
  }: {
    agenda?: any[]
    space?: string
    callId?: string
    onProgress?: (percentage: number, counts: Counts | null) => void
  } = {}
) {
  const frame: client.Frame = {
    t: 'minutes',
    transcript,
    people,
    agenda,
    language: settings.get('speechLanguage')
  }
  if (space && callId) Object.assign(frame, { space, callId })
  return job<{ minutes: any; model: string; at: number }>('llm', 'llm', frame, { onProgress })
}

// Your own minutes of a call, as this phone kept them: { minutes, model, at } or null. No model
export async function myMinutes(space: string, callId: string) {
  const answer = await job<{ kept: any }>(
    'mine',
    'llm',
    { t: 'my-minutes', space, callId },
    { needs: false }
  ).promise
  return answer?.kept || null
}

// What the LLM finds in a transcript (11.13, 11.22): 'findings' (entries, people, known, day) or
// 'questions' (entries, people). Resolves { result, model }
export function detect(
  kind: 'findings' | 'questions',
  payload: Record<string, unknown>,
  { onProgress }: { onProgress?: (percentage: number, counts: Counts | null) => void } = {}
) {
  return job<{ result: any; model: string }>(
    'detect',
    'llm',
    { t: 'detect', kind, ...payload },
    { onProgress }
  )
}

// A call's chapters, kept on this phone. mode 'cached' reads what was kept and needs no model
export function chapters(
  space: string,
  callId: string,
  transcript: { name: string; startMs: number; text: string }[],
  {
    mode = '',
    onProgress
  }: { mode?: string; onProgress?: (percentage: number, counts: Counts | null) => void } = {}
) {
  return job<{ chapters: { startMs: number; title: string }[] | null; model: string; at: number }>(
    'chapters',
    'llm',
    { t: 'chapters', space, callId, transcript, mode, language: settings.get('speechLanguage') },
    { onProgress, needs: mode !== 'cached' }
  )
}

// A room's calls indexed on this phone to ask about (8.4): space '<identity key>/<room id>', docs
// the worker's get-index-docs pieces. Resolves { added, removed, total }
export function index(space: string, docs: unknown[]) {
  return job<{ added: number; removed: number; total: number }>('index', 'embed', {
    t: 'index',
    space,
    docs
  })
}

// A question about a room's calls, answered from its index: onDelta(text) as the answer grows;
// resolves { text, citations }. The LLM must be here too
export function askMeetings(
  space: string,
  question: string,
  { onDelta, today }: { onDelta?: (text: string) => void; today?: string } = {}
): Job<{ text: string; citations: any[] }> {
  const id = 'ask:' + ++nextId
  const promise = (async () => {
    if (!client.built()) throw unavailableError()
    if (!(await ready('embed')) || !hasModel('llm')) throw noModelError()
    if (await onSimulator()) throw simulatorError()
    hold()
    if (onDelta) deltas.set(id, onDelta)
    modelJobs.add(id)
    try {
      const frame: client.Frame = { t: 'ask', id, space, question }
      if (today) frame.today = today
      const answer = (await ask(id, frame)) as any
      const model = picked('llm')?.id
      if (model) remember(model, { ran: true })
      return answer
    } finally {
      modelJobs.delete(id)
      deltas.delete(id)
      release()
    }
  })()
  return { promise, cancel: () => cancel(id) }
}

// "Since last time" (11.14) and the week's summary (11.23), outside a call
export function prepareSummary(facts: unknown) {
  return job<{ summary: string; model: string }>('prepare', 'llm', {
    t: 'prepare',
    facts,
    language: settings.get('speechLanguage')
  })
}

export function summarizeWeek(days: unknown) {
  return job<{ summary: { summary: string }; model: string }>('week', 'llm', {
    t: 'week-summary',
    days,
    language: settings.get('speechLanguage')
  })
}

export function unload(kind: Kind) {
  if (!client.running()) return Promise.resolve()
  return ask('unload:' + kind, { t: 'unload', kind }).then(() => undefined)
}

// Capy leaves the front, or the phone runs short of memory: what the LLM and the embedding model
// were doing stops (after-call.ts asks again later) and they're let go of, before iOS frees Capy
let lastApp = AppState.currentState
function letGo() {
  if (!client.running()) return
  for (const id of [...modelJobs]) cancel(id)
  for (const kind of ['llm', 'embed'] as Kind[]) {
    if (state.kinds[kind].loaded) unload(kind).catch(() => {})
  }
}
AppState.addEventListener('change', (next) => {
  if (lastApp === 'active' && next !== 'active') letGo()
  lastApp = next
})
if (Platform.OS === 'ios') AppState.addEventListener('memoryWarning', letGo)

export function busy() {
  return modelJobs.size > 0
}

// ---- Transcribing

// pcm: 16 kHz mono s16le, at most 30 s. Resolves with { text, segments: [{ startMs, endMs, text }],
// ms, language }. No model on this phone: rejects err.noModel, and no download starts
export async function transcribe(pcm: Int16Array) {
  hold()
  try {
    if (!(await ready('asr'))) throw noModelError()
    const id = 'asr:' + ++nextId
    const frame = await ask(id, {
      t: 'transcribe',
      id,
      pcm: base64Of(pcm),
      language: language()
    })
    const model = picked('asr')?.id
    if (model && !historyOf()[model]?.ran) remember(model, { ran: true })
    return {
      text: String(frame.text ?? ''),
      segments: Array.isArray(frame.segments) ? frame.segments : [],
      ms: Number(frame.ms) || 0,
      language: String(frame.language ?? '')
    }
  } finally {
    release()
  }
}

// A voice message's sound (any rate, mono) into its words: '' when none were heard
export async function transcribeSamples(samples: Float32Array | Int16Array, rate: number) {
  hold()
  try {
    if (!(await ready('asr'))) throw noModelError()
    const pcm = await toWhisper(samples, rate)
    const parts: string[] = []
    const step = PIECE_S * RATE
    for (let from = 0; from < pcm.length; from += step) {
      const result = await transcribe(pcm.subarray(from, from + step))
      if (result.text.trim()) parts.push(result.text.trim())
    }
    return parts.join(' ')
  } finally {
    release()
  }
}

// The transcription model into memory before the first thing you say, if it is on the phone (a call
// with "Transcribe my voice" on calls it when it starts; nothing downloads)
export function prepare() {
  if (!transcribing() || !client.built()) return
  hold()
  ready('asr')
    .then((here) => (here ? ask('load:asr', { t: 'load', kind: 'asr' }) : null))
    .catch(() => {})
    .finally(release)
}

type CallSource = {
  onTalking(fn: (talking: boolean, muted: boolean) => void): () => void
  // each 20 ms of your mic at 48 kHz, as the mic hears it, while unmuted (media, README.md)
  onSamples?: (fn: (samples: Float32Array) => void, needed?: () => boolean) => () => void
}

// Your voice into a call's transcript while the mic is on: 'add-segment' to the room worker for
// each utterance, words when "Transcribe my voice" is on and the model is here, timing only (text
// '') otherwise, as the desktop does. A secure room has no transcript
export function startCallTranscript({
  roomId,
  callId,
  clock,
  call,
  onSegment
}: {
  roomId: string
  callId: () => string | null
  clock: () => number
  call: CallSource
  onSegment?: (segment: Segment) => void
}) {
  if (getRoom(roomId)?.secure) return { stop: () => Promise.resolve() }
  hold()
  prepare()
  const transcriber = createTranscriber({
    clock,
    transcribing: () => transcribing() && hasModel('asr'),
    transcribe: (pcm) => transcribe(pcm),
    onSegment: (segment) => {
      const id = callId()
      if (id) bus.send({ type: 'add-segment', roomId, callId: id, ...segment })
      onSegment?.(segment)
    }
  })
  // "Transcribe my voice" turned on during the call: the model is looked for and loaded then, or
  // the words wait for a status this runtime never asked for (and the call stays timing only)
  let on = transcribing()
  const offs = [
    // the samples only while there are to be words (else each piece is counted, empty)
    call.onSamples?.(
      (samples) => transcriber.frame(samples),
      () => transcribing() && hasModel('asr')
    ),
    call.onTalking((talking, muted) => transcriber.talking(talking && !muted)),
    settings.subscribe(() => {
      if (transcribing() && !on) prepare()
      on = transcribing()
    })
  ]
  let stopped: Promise<void> | null = null
  return {
    stop() {
      if (stopped) return stopped
      for (const off of offs) off?.()
      stopped = transcriber.stop().finally(release)
      return stopped
    }
  }
}

// Lets the models go and terminates the worklet (it comes back on the next need)
export async function stop() {
  await client.stop()
  // the worklet let go of QVAC's files: what downloads left in its registry store goes
  if (!client.running()) await device.qvacCacheRemove()
  const kinds = { ...state.kinds }
  for (const kind of KINDS) kinds[kind] = { ...kinds[kind], loaded: false }
  set({ kinds, known: false })
}

// ---- The shape the call, the chat and Settings read before 0.0.2: the transcription model in use

function legacyOf(): ModelState {
  if (typeof state === 'undefined') {
    return {
      state: client.built() ? 'unknown' : 'none',
      loading: false,
      available: client.built(),
      percentage: null,
      downloaded: null,
      total: null,
      waiting: false,
      error: null,
      memory: null
    }
  }
  const asr = state.kinds.asr
  const here = pickedOf('asr', asr.downloaded, settings.get(KEYS.asr))
  return {
    state: !state.available
      ? 'none'
      : asr.coming
        ? 'downloading'
        : !state.known
          ? 'unknown'
          : here
            ? asr.loaded
              ? 'loaded'
              : 'here'
            : 'none',
    loading: false,
    available: state.available,
    percentage: asr.percentage,
    downloaded: asr.bytes?.downloaded ?? null,
    total: asr.bytes?.total ?? (here ? sizeOf(here) : null),
    waiting: asr.waiting,
    error: asr.error,
    memory: reading?.total ?? null
  }
}

export function useModel(): ModelState {
  return useSyncExternalStore(subscribe, () => legacy)
}

// What a model of a kind is called, for the lines that say whose words they are
export function nameOf(id: string | null | undefined) {
  return modelById(id)?.name || ''
}

// Dev builds: the measured run of devtest.ts, asked for with a file in the app's documents
if (__DEV__) require('./devtest')
