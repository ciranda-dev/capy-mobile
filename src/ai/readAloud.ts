import { useSyncExternalStore } from 'react'
import { Directory, File, Paths } from 'expo-file-system'
import b4a from 'b4a'
import * as client from './client'
import { lang, t } from '../i18n'
import { budgetOf } from './models'
import { lastReading, measure } from './state'
import {
  ask,
  cancel,
  hold,
  newId,
  readerAside,
  release,
  unavailableError,
  withTimeout,
  STATUS_WAIT
} from './worklet'
import { native, onPlayer } from '../media/native'
import { get, set } from '../screens/settings/prefs'
import * as lock from '../lock/state'
import { humanOf } from './errors'
import { nextSpeed, speedOf, voiceFits, voicesOf, wavOf } from './voices'

type Voice = { cached: boolean; size: number | null }
type Reading = {
  what: string
  state: 'preparing' | 'playing' | 'paused' | 'failed'
  failed: string | null
}
type Shown = {
  voice: Voice | null
  coming: { percentage: number | null; waiting: boolean } | null
  error: string | null
  reading: Reading | null
}

let shown: Shown = { voice: null, coming: null, error: null, reading: null }
const listeners = new Set<() => void>()
let asked: Promise<unknown> | null = null
let job: { id: string; files: string[]; player: string | null; done: boolean } | null = null
let count = 0
let voiceStopped = false
const folder = new Directory(Paths.cache, 'capy-speech')

// pieces left by a Capy that was closed while reading
try {
  if (folder.exists) folder.delete()
} catch (err) {
  console.error('read aloud: clear', err)
}

function update(next: Partial<Shown>) {
  shown = { ...shown, ...next }
  for (const fn of [...listeners]) fn()
}

function setReading(next: Partial<Reading> | null) {
  update({ reading: next && shown.reading ? { ...shown.reading, ...next } : (next as Reading) })
}

export function useReadAloud(): Shown {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => shown
  )
}

export function fits() {
  // 'asr' skips the low-RAM cut the notes models get: a voice is small enough
  return voiceFits(budgetOf(lastReading(), 'asr'))
}

// a voice never downloaded never starts the AI worklet
export function offered() {
  if (!get('readAloudHere')) return false
  if (!asked) {
    asked = Promise.all([speechStatus(), measure().catch(() => null)]).catch(() => {
      asked = null
    })
  }
  return !!native && shown.voice?.cached !== false && fits() !== 'heavy'
}

client.on((frame) => {
  switch (frame.t) {
    case 'speech-status':
      set('readAloudHere', frame.cached === true)
      update({
        voice: {
          cached: frame.cached === true,
          size: Number.isFinite(frame.size) && frame.size > 0 ? frame.size : null
        }
      })
      client.settle('speech-status', frame)
      client.settle('speech-delete', frame)
      break
    case 'progress':
    case 'waiting':
    case 'resumed':
      if (frame.kind !== 'tts' || !shown.coming) return
      update({
        coming:
          frame.t === 'progress'
            ? { ...shown.coming, percentage: Number(frame.percentage) || 0 }
            : { ...shown.coming, waiting: frame.t === 'waiting' }
      })
      break
    case 'loaded':
      if (frame.kind !== 'tts') return
      set('readAloudHere', true)
      update({ voice: { cached: true, size: shown.voice?.size ?? null } })
      client.settle('load:tts', frame)
      break
    case 'speech':
      if (job?.id === frame.id && typeof frame.pcm === 'string') {
        keep(b4a.from(frame.pcm, 'base64'), Number(frame.rate) || 44100)
      }
      break
    case 'spoken':
      client.settle(frame.id, frame)
      break
    case 'error':
      if (frame.kind === 'tts' && frame.id === undefined) {
        const key =
          frame.request === 'speech-load'
            ? 'load:tts'
            : frame.request === 'speech-delete'
              ? 'speech-delete'
              : 'speech-status'
        client.fail(key, humanOf(frame.message).message, frame.cancelled === true, {})
      }
      break
  }
})

onPlayer((id, state) => {
  if (state !== 'ended' || !job || id !== job.player) return
  native?.playerRelease(id)
  drop(job.files.shift())
  job.player = null
  next()
})

export async function speechStatus() {
  if (!client.built()) return null
  hold()
  try {
    await withTimeout(ask('speech-status', { t: 'speech-status' }), STATUS_WAIT)
  } catch (err: any) {
    update({ error: String(err?.message ?? err) })
    throw err
  } finally {
    release()
  }
  return shown.voice
}

export async function downloadVoice() {
  if (!client.built()) throw unavailableError()
  if (shown.coming) return
  hold()
  update({ coming: { percentage: 0, waiting: false }, error: null })
  voiceStopped = false
  try {
    await readerAside()
    // cancelled before the worker was asked to load: nothing there to stop
    if (voiceStopped) return
    await ask('load:tts', { t: 'speech-load' })
  } catch (err: any) {
    if (!err?.cancelled) update({ error: String(err?.message ?? err) })
  } finally {
    update({ coming: null })
    release()
  }
  await speechStatus().catch(() => null)
}

export function cancelDownload() {
  voiceStopped = true
  if (client.running()) client.send({ t: 'cancel-load', kind: 'tts' })
}

export async function removeVoice() {
  if (!client.built()) return
  hold()
  update({ error: null })
  try {
    await withTimeout(ask('speech-delete', { t: 'speech-delete' }), STATUS_WAIT)
  } catch (err: any) {
    update({ error: String(err?.message ?? err) })
  } finally {
    release()
  }
}

export function read(
  text: string,
  what: string,
  { language = 'auto', secure = true }: { language?: string; secure?: boolean } = {}
) {
  stop()
  if (!native) return
  const id = newId('speak')
  const mine = { id, files: [] as string[], player: null as string | null, done: false }
  job = mine
  update({ reading: { what, state: 'preparing', failed: null } })
  hold()
  readerAside()
    .then(() => {
      // stopped while the reader went: never sent
      if (job !== mine) return
      return ask(id, {
        t: 'speak',
        id,
        text,
        language,
        secure,
        fallback: lang,
        voices: voicesOf(get('readAloudVoices'))
      })
    })
    .then(() => {
      mine.done = true
      if (job === mine && !mine.player) next()
    })
    .catch((err: any) => {
      if (job !== mine || shown.reading?.state === 'failed') return
      if (err?.code !== 'language' && !err?.cancelled) console.error('read aloud:', err?.message)
      fail(
        err?.code === 'language'
          ? t('Capy can’t read this language aloud')
          : err?.cancelled
            ? t('Not during a call on this phone')
            : null
      )
    })
    .finally(release)
}

function keep(pcm: Uint8Array, rate: number) {
  const file = new File(folder, ++count + '.wav')
  try {
    if (!folder.exists) folder.create()
    file.write(wavOf(pcm, rate))
  } catch (err) {
    console.error('read aloud: write', err)
    fail()
    return
  }
  job?.files.push(file.uri)
  if (job && !job.player && shown.reading?.state === 'preparing') next()
}

async function next() {
  const mine = job
  const state = shown.reading?.state
  if (!mine || !native || state === 'paused' || state === 'failed') return
  const uri = mine.files[0]
  if (!uri) {
    if (mine.done) stop()
    else setReading({ state: 'preparing' })
    return
  }
  const id = 'speech:' + count + ':' + mine.files.length
  mine.player = id
  setReading({ state: 'playing' })
  try {
    await native.playerLoad(id, decodeURI(uri.replace(/^file:\/\//, '')))
    if (job !== mine || mine.player !== id) return native.playerRelease(id)
    native.playerRate(id, speedOf(get('readAloudSpeed')))
    if (shown.reading?.state === 'playing') native.playerPlay(id)
  } catch (err) {
    console.error('read aloud: play', err)
    native.playerRelease(id)
    if (job === mine) fail()
  }
}

export function toggle() {
  const mine = job
  const state = shown.reading?.state
  if (!mine || !native) return
  if (state === 'playing') {
    if (mine.player) native.playerPause(mine.player)
    setReading({ state: 'paused' })
  } else if (state === 'paused') {
    setReading({ state: 'playing' })
    if (mine.player) native.playerPlay(mine.player)
    else next()
  }
}

export function faster() {
  const rate = nextSpeed(get('readAloudSpeed'))
  set('readAloudSpeed', rate)
  if (job?.player) native?.playerRate(job.player, rate)
  update({})
}

export function stop() {
  const mine = job
  if (!mine) return
  job = null
  if (!mine.done) cancel(mine.id)
  if (mine.player) native?.playerRelease(mine.player)
  for (const uri of mine.files) drop(uri)
  update({ reading: null })
}

function fail(why: string | null = null) {
  const mine = job
  if (!mine) return
  if (!mine.done) cancel(mine.id)
  mine.done = true
  if (mine.player) native?.playerRelease(mine.player)
  mine.player = null
  for (const uri of mine.files.splice(0)) drop(uri)
  setReading({ state: 'failed', failed: why || t('Couldn’t read it aloud') })
}

// nothing is said behind Capy's lock
lock.subscribe(() => {
  if (lock.snapshot().locked) stop()
})

function drop(uri: string | undefined) {
  if (!uri) return
  try {
    new File(uri).delete()
  } catch (err) {
    console.error('read aloud: drop', err)
  }
}
