import { useSyncExternalStore } from 'react'
import * as client from './client'
import * as settings from '../store/settings'
import * as device from './device'
import { whisperLanguage } from './speech'
import {
  KEYS,
  MODELS,
  pickedOf,
  sizeOf,
  verdictOf,
  type History,
  type Kind,
  type Model
} from './models'
import { lang } from '../i18n'

type KindState = {
  model: string | null
  loaded: boolean
  downloaded: string[]
  coming: string | null
  percentage: number | null
  bytes: { downloaded: number; total: number } | null
  waiting: boolean
  queued: boolean
  error: string | null
  failed: string | null
}

export type NmtModel = { size: number; cached: boolean }

export type AiState = {
  available: boolean
  known: boolean
  unreachable: string | null
  kinds: Record<Kind, KindState>
  nmt: Record<string, NmtModel>
  nmtComing: string | null
  nmtPercent: number | null
  nmtError: { model: string; message: string } | null
  history: Record<string, History>
}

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

const LOADING = 'aiLoading'
const HISTORY = 'aiHistory'

export const emptyKind = (): KindState => ({
  model: null,
  loaded: false,
  downloaded: [],
  coming: null,
  percentage: null,
  bytes: null,
  waiting: false,
  queued: false,
  error: null,
  failed: null
})

let state: AiState = {
  available: client.built(),
  known: false,
  unreachable: null,
  kinds: { asr: emptyKind(), llm: emptyKind(), embed: emptyKind(), ocr: emptyKind() },
  nmt: {},
  nmtComing: null,
  nmtPercent: null,
  nmtError: null,
  history: historyOf()
}
let reading: device.Reading | null = null
let legacy: ModelState = legacyOf()
const listeners = new Set<() => void>()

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

export function historyOf(): AiState['history'] {
  const value = settings.get(HISTORY)
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

export function remember(id: string, mark: History) {
  const all = historyOf()
  const next = { ...all, [id]: { ...all[id], ...mark } }
  if (mark.ran) delete next[id].closed
  settings.set(HISTORY, next, { quiet: true })
  set({ history: next })
}

export function forgetClosed(id: string) {
  const all = historyOf()
  if (!all[id]?.closed) return
  const next = { ...all, [id]: { ...all[id] } }
  delete next[id].closed
  settings.set(HISTORY, next, { quiet: true })
  set({ history: next })
}

export function loadBegan(id: string) {
  settings.set(LOADING, { id, at: Date.now() }, { quiet: true })
}

export function loadEnded() {
  if (settings.get(LOADING)) settings.set(LOADING, null, { quiet: true })
}

export function loading(): string | null {
  const id = settings.get(LOADING)?.id
  return typeof id === 'string' ? id : null
}

export function set(next: Partial<AiState>) {
  state = { ...state, ...next }
  legacy = legacyOf()
  for (const fn of [...listeners]) fn()
}

export function setKind(kind: Kind, next: Partial<KindState>) {
  set({ kinds: { ...state.kinds, [kind]: { ...state.kinds[kind], ...next } } })
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function snapshot() {
  return state
}

export function legacySnapshot() {
  return legacy
}

export function downloaded(kind: Kind) {
  return state.kinds[kind].downloaded
}

export function picked(kind: Kind): Model | null {
  return pickedOf(kind, downloaded(kind), settings.get(KEYS[kind]))
}

export function hasModel(kind: Kind) {
  return !!picked(kind)
}

export function mayHave(kind: Kind) {
  const stored = settings.get(KEYS[kind])
  return typeof stored === 'string' && MODELS[kind].some((model) => model.id === stored)
}

export function transcribing() {
  return settings.get('transcribe') === true
}

export function setTranscribing(on: boolean) {
  settings.set('transcribe', on)
}

export function useTranscribing() {
  return useSyncExternalStore(settings.subscribe, transcribing)
}

export function language() {
  return whisperLanguage(settings.get('speechLanguage'), lang)
}

export async function measure() {
  reading = await device.read()
  for (const fn of [...listeners]) fn()
  return reading
}

export function lastReading() {
  return reading
}

export async function verdictNow(kind: Kind) {
  const model = picked(kind)
  if (!model) return null
  const now = (await measure().catch(() => null)) ?? reading
  const all = historyOf()
  return verdictOf(model, now, all[model.id], all)
}

function legacyOf(): ModelState {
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
