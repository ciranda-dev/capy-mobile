/* global __DEV__ */
import { useSyncExternalStore } from 'react'
import { Directory } from 'expo-file-system'
import * as client from './client'
import * as settings from '../store/settings'
import * as device from './device'
import { KEYS, KINDS, MODELS, type Kind } from './models'
import { PHOTO_MODEL, fitOf, type PhotoFit } from './photo'
import {
  emptyKind,
  forgetClosed,
  hasModel,
  legacySnapshot,
  historyOf,
  loadBegan,
  loadEnded,
  remember,
  picked,
  set,
  setKind,
  setTranscribing,
  snapshot,
  subscribe,
  type AiState,
  type ModelState
} from './state'
import {
  STATUS_WAIT,
  ask,
  cancel,
  configure,
  hold,
  homeReady,
  modelFor,
  modelJobs,
  newId,
  onSimulator,
  photoDownloads,
  progress,
  refresh,
  release,
  stop,
  unavailableError,
  withTimeout,
  type Counts
} from './worklet'

const PHOTO_FIT_WAIT = 4 * 60 * 1000

export const MODEL = {
  id: 'WHISPER_BASE_Q8_0',
  name: 'Whisper Base',
  label: 'Standard',
  note: 'Fast, and good for most calls',
  tongues: 'About 100 languages',
  size: 82e6
}

export function useAi(): AiState {
  return useSyncExternalStore(subscribe, snapshot)
}

export function useModel(): ModelState {
  return useSyncExternalStore(subscribe, legacySnapshot)
}

export async function download(kind: Kind = 'asr', id: string = modelFor(kind)) {
  if (!client.built()) throw unavailableError()
  const model = MODELS[kind].find((entry) => entry.id === id)
  if (!model) throw new client.AiError('Capy does not offer that model')
  if (snapshot().kinds[kind].coming) return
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

export function cancelDownload(kind: Kind = 'asr') {
  if (client.running()) client.send({ t: 'cancel-load', kind })
}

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

export async function removeAll() {
  if (!client.built()) return
  await homeReady
  await stop()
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

export async function nmtStatus(models: string[]) {
  if (!client.built() || models.length === 0) return snapshot().nmt
  hold()
  try {
    await withTimeout(ask('nmt-status', { t: 'nmt-status', models }), STATUS_WAIT)
  } catch {
  } finally {
    release()
  }
  return snapshot().nmt
}

export async function nmtDownload(model: string) {
  if (!client.built()) throw unavailableError()
  if (snapshot().nmtComing) return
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

export async function translate(text: string, { from = '', to }: { from?: string; to: string }) {
  hold()
  try {
    const id = newId('nmt')
    return await ask(id, { t: 'translate', id, text, from, to })
  } finally {
    release()
  }
}

export function translateMessage(
  text: string,
  {
    to,
    from = '',
    secure,
    mentions = []
  }: { to: string; from?: string; secure: boolean; mentions?: { start: number; end: number }[] }
) {
  const id = newId('message')
  hold()
  const frame: client.Frame = { t: 'translate-message', id, text, to, secure: secure !== false }
  if (from) frame.from = from
  if (mentions.length > 0) frame.mentions = mentions.map(({ start, end }) => ({ start, end }))
  const promise = ask(id, frame).finally(release)
  return { promise, cancel: () => cancel(id) }
}

export async function photoFit(): Promise<PhotoFit> {
  if (!client.built()) return fitOf({ verdict: 'unavailable' })
  hold()
  try {
    if (await onSimulator()) return fitOf({ verdict: 'unavailable' })
    if (historyOf()[PHOTO_MODEL]?.closed) return fitOf({ verdict: 'too-large' })
    const id = newId('photo-fit')
    try {
      return fitOf(await withTimeout(ask(id, { t: 'photo-fit', id }), PHOTO_FIT_WAIT))
    } finally {
      client.fail(id, 'The AI stopped answering.')
    }
  } catch (err: any) {
    console.error('ai: photo fit', err?.message)
    return fitOf(null)
  } finally {
    release()
  }
}

export function editPhoto(
  photo: string,
  instruction: string,
  {
    onStep,
    onDownload
  }: { onStep: (counts: Counts | null) => void; onDownload: (frame: client.Frame) => void }
) {
  if (!client.built()) return { promise: Promise.reject(unavailableError()), cancel: () => {} }
  const id = newId('photo')
  hold()
  loadBegan(PHOTO_MODEL)
  // only once the model is in, so leaving Capy doesn't throw away a half-done download
  progress.set(id, (_, counts) => {
    modelJobs.add(id)
    onStep(counts)
  })
  photoDownloads.add(onDownload)
  const promise = ask(id, { t: 'photo-edit', id, photo, instruction })
    .then((answer) => {
      remember(PHOTO_MODEL, { ran: true })
      return answer
    })
    .finally(() => {
      loadEnded()
      keepHomeOut()
      modelJobs.delete(id)
      progress.delete(id)
      photoDownloads.delete(onDownload)
      release()
    })
  return { promise, cancel: () => cancel(id) }
}

export async function removePhotoModel() {
  if (!client.built()) throw unavailableError()
  const id = newId('photo-delete')
  hold()
  try {
    await withTimeout(ask(id, { t: 'photo-delete', id }), STATUS_WAIT)
  } finally {
    client.fail(id, 'The AI stopped answering.')
    keepHomeOut()
    release()
  }
}

if (__DEV__) require('./devtest')
