// Background effects in calls (1.0.20, design-1.0.20/background-effects.md §8): blur or a picture
// behind you, drawn on this phone by @ciranda/backdrop-react-native before your camera's frames are
// packed (modules/capy-media calls its engine, Vision on iOS, LiteRT on Android). This file is the
// one place the app keeps what the person picked and tells the engine:
// - the pick is this phone's setting `background` (store/settings.ts), the desktop's shape:
//   { mode: 'off' | 'blur' | 'image', strength: 'light' | 'strong', image: 'mist' | … | 'own:<id>' }
// - it reaches the engine only while a lobby or a call holds the camera (holdEffect, native.ts):
//   photos and video messages go as the camera sees them (spec §2, "Calls only")
// - the engine's state comes back here (one listener), and a stop is handed to the call first
//   (onStopped) so its camera is off for the others before anything else changes
// - your own pictures (up to 3) are this phone's, per identity, in the app's documents
//   (capy-backgrounds/<identity>/<id>.jpg, re-encoded with no metadata), never in the account,
//   never replicated, never in a bug report, and erased with Log out and erase (eraseOwnPictures)
//
// Fail closed is the engine's (it never passes a raw frame while an effect is picked) and the
// camera's (capy-media packs nothing the engine refused); this file never turns an effect off by
// itself while a call's camera may be sending, only after the call let go of it (a 'too-slow' check).
import { useSyncExternalStore } from 'react'
import { Directory, File, Paths } from 'expo-file-system'
import * as backdrop from '@ciranda/backdrop-react-native'
import * as picker from 'expo-image-picker'
import * as settings from '../store/settings'
import * as me from '../store/me'
import { opened } from '../lib/picking'
import { t } from '../i18n'
import {
  DEFAULT_PICK,
  frameAllowed as allowedFor,
  labelOf,
  moduleModeOf,
  OWN_ID,
  pickOf,
  type BackgroundMode,
  type BackgroundPick
} from './background-rules'

export { DEFAULT_PICK, labelOf, moduleModeOf, pickOf }
export type { BackgroundMode, BackgroundPick }

export type BackgroundStatus = backdrop.BackdropStatus
export type OwnPicture = { id: string; uri: string; addedAt: number }

export const KEY = 'background'
export const MAX_OWN = 3

// The bundled pictures, in the picker's order, with the English name t() reads aloud (spec §4)
export const BUNDLED: { id: backdrop.BundledPicture; name: string; thumbnail: number }[] =
  backdrop.pictures.map((picture) => ({
    id: picture.id,
    name: { mist: 'Mist', linen: 'Linen', lamp: 'Lamp light', dusk: 'Dusk' }[picture.id],
    thumbnail: picture.thumbnail
  }))

// ---- what is picked

export function supported(): boolean {
  return backdrop.isSupported()
}

let pickNow: BackgroundPick = pickOf(settings.get(KEY))
settings.subscribe(() => {
  const next = pickOf(settings.get(KEY))
  if (sameModeAndPicture(next, pickNow) && next.strength === pickNow.strength) return
  pickNow = next
  for (const fn of [...pickListeners]) fn()
  apply()
})
const pickListeners = new Set<() => void>()

export function getPick(): BackgroundPick {
  return pickNow
}

export function usePick(): BackgroundPick {
  return useSyncExternalStore(
    (fn) => {
      pickListeners.add(fn)
      return () => pickListeners.delete(fn)
    },
    () => pickNow
  )
}

// Picks one (the sheet's rows and tiles; a stop's "turn the camera on without the effect"). Applies
// at once to a lobby's or a call's camera; an own picture that is gone picks Off instead
export function setPick(next: Partial<BackgroundPick>) {
  const pick = pickOf({ ...pickNow, ...next })
  if (pick.mode === 'image' && pick.image.startsWith('own:') && !ownFile(pick.image.slice(4))) {
    settings.set(KEY, { ...pick, mode: 'off', image: 'mist' })
    return
  }
  settings.set(KEY, pick)
}

function sameModeAndPicture(a: BackgroundPick, b: BackgroundPick) {
  return moduleModeOf(a) === moduleModeOf(b) && (moduleModeOf(a) !== 'image' || a.image === b.image)
}

// ---- the engine, while a lobby or a call holds the camera

let holders = 0
let applied: { mode: backdrop.BackdropMode; picture: string | null } = {
  mode: 'off',
  picture: null
}
let applying: Promise<void> = Promise.resolve()

// A lobby or a call holds the camera with the effect (src/media/native.ts holdCamera's `effect`).
// Resolves once the engine has the pick, so the first frame the camera hands over is processed
export function holdEffect(): { ready: Promise<void>; release: () => void } {
  holders++
  let released = false
  return {
    ready: apply(),
    release() {
      if (released) return
      released = true
      holders--
      apply()
    }
  }
}

export function effectHeld() {
  return holders > 0
}

// Whether a camera frame may be encoded for a call: always while Off; while an effect is picked,
// only one the engine processed (capy-media marks it in the frame's header, byte 10 = 1). Read
// from the pick itself, so from the tap on nothing raw goes, even before the engine heard of it
export function frameAllowed(frame: Uint8Array): boolean {
  return allowedFor(moduleModeOf(pickNow), applied.mode, frame)
}

function pictureOf(pick: BackgroundPick): backdrop.BackdropPicture | null {
  if (pick.mode !== 'image') return null
  if (backdrop.isBundled(pick.image)) return { bundled: pick.image }
  const file = ownFile(pick.image.slice(4))
  return file ? { uri: file.uri } : null
}

// Tells the engine what applies now, one change at a time and only when it changed
function apply(): Promise<void> {
  applying = applying.then(async () => {
    const pick = holders > 0 ? pickNow : DEFAULT_PICK
    const picture = pictureOf(pick)
    const mode = picture || pick.mode !== 'image' ? moduleModeOf(pick) : 'off'
    const ref = picture ? backdrop.pictureRef(picture) : null
    // a stopped engine is told again even with the same pick: setEffect is what lets it go on
    const stopped = statusNow.state === 'stopped'
    if (!stopped && applied.mode === mode && applied.picture === ref) return
    if (mode !== 'off' && !supported()) return
    try {
      await backdrop.setEffect(mode, picture)
      applied = { mode, picture: ref }
    } catch (err: any) {
      console.warn('background:', err?.code, err?.message)
      // the picture can't be read any more: Off, said by the sheet as a pick that went back
      if (mode !== 'off') {
        settings.set(KEY, { ...pickNow, mode: 'off' })
        try {
          await backdrop.setEffect('off')
          applied = { mode: 'off', picture: null }
        } catch {}
      }
    }
  })
  return applying
}

// ---- what the engine says

let statusNow: BackgroundStatus = backdrop.status()
const statusListeners = new Set<() => void>()
const stopHandlers = new Set<(status: BackgroundStatus) => void>()
// The modes a check found too slow this session, with the p95 it measured (the sheet's hint)
let verdicts: Partial<Record<backdrop.BackdropMode, number>> = {}

backdrop.onStatus((status) => {
  statusNow = status
  // picking a refused mode again measures again (spec §10.2): its hint stays until a check passes
  if ((status.state === 'on' || status.state === 'lower') && status.mode in verdicts) {
    const { [status.mode]: _passed, ...rest } = verdicts
    verdicts = rest
  }
  if (status.state === 'stopped') {
    // the call first: its camera off for the others before anything else here changes
    for (const fn of [...stopHandlers]) {
      try {
        fn(status)
      } catch (err) {
        console.error('background: a stop handler', err)
      }
    }
    if (status.reason === 'too-slow') {
      verdicts = { ...verdicts, [status.mode]: status.p95Ms ?? 0 }
      // the pick goes back to Off (spec §8d); the engine was told nothing yet, so it keeps
      // refusing frames until apply() below, after the call let go of its camera
      settings.set(KEY, { ...pickNow, mode: 'off' })
    }
  }
  for (const fn of [...statusListeners]) fn()
})

export function getStatus(): BackgroundStatus {
  return statusNow
}

export function useStatus(): BackgroundStatus {
  return useSyncExternalStore(
    (fn) => {
      statusListeners.add(fn)
      return () => statusListeners.delete(fn)
    },
    () => statusNow
  )
}

// The call registers here: run first, synchronously, on every stop of the engine
export function onStopped(fn: (status: BackgroundStatus) => void): () => void {
  stopHandlers.add(fn)
  return () => {
    stopHandlers.delete(fn)
  }
}

// A mode a check refused this session, with its measured p95 (null: none refused it)
export function tooSlow(mode: backdrop.BackdropMode): number | null {
  const ms = verdicts[mode]
  return typeof ms === 'number' ? ms : null
}

export function useTooSlow(mode: backdrop.BackdropMode): number | null {
  useStatus()
  return tooSlow(mode)
}

// Counts for the call log (never a frame)
export function stats() {
  return backdrop.stats()
}

// ---- your own pictures (per identity, on this phone only)

const ROOT = 'capy-backgrounds'
const ownListeners = new Set<() => void>()
let ownCache: { key: string | null; list: OwnPicture[] } = { key: null, list: [] }

function identity(): string | null {
  const key = me.snapshot().me?.key
  return typeof key === 'string' && /^[0-9a-f]{16,128}$/.test(key) ? key : null
}

function dirOf(key: string) {
  return new Directory(Paths.document, ROOT, key)
}

function indexOf(key: string) {
  return new File(Paths.document, ROOT, key, 'backgrounds.json')
}

function readIndex(key: string): { id: string; addedAt: number }[] {
  try {
    const file = indexOf(key)
    if (!file.exists) return []
    const list = JSON.parse(file.textSync())
    return Array.isArray(list)
      ? list.filter((item) => typeof item?.id === 'string' && OWN_ID.test(item.id))
      : []
  } catch {
    return []
  }
}

function writeIndex(key: string, list: { id: string; addedAt: number }[]) {
  const dir = dirOf(key)
  if (!dir.exists) dir.create({ intermediates: true })
  indexOf(key).write(JSON.stringify(list.map(({ id, addedAt }) => ({ id, addedAt }))))
}

function ownFile(id: string): File | null {
  const key = identity()
  if (!key || !OWN_ID.test(id)) return null
  const file = new File(Paths.document, ROOT, key, id + '.jpg')
  return file.exists ? file : null
}

export function ownPictures(): OwnPicture[] {
  const key = identity()
  if (ownCache.key === key) return ownCache.list
  const list = key
    ? readIndex(key)
        .map((item) => {
          const file = new File(Paths.document, ROOT, key, item.id + '.jpg')
          return file.exists
            ? { id: item.id, uri: file.uri, addedAt: Number(item.addedAt) || 0 }
            : null
        })
        .filter((item): item is OwnPicture => item !== null)
        .slice(0, MAX_OWN)
    : []
  ownCache = { key, list }
  return list
}

function ownChanged() {
  ownCache = { key: null, list: [] }
  for (const fn of [...ownListeners]) fn()
}
me.subscribe(() => {
  if (ownCache.key !== identity()) ownChanged()
})

export function useOwnPictures(): OwnPicture[] {
  return useSyncExternalStore((fn) => {
    ownListeners.add(fn)
    return () => ownListeners.delete(fn)
  }, ownPictures)
}

// "Add your picture…": the photo library (no camera), then the still re-encoded on this phone by
// the backdrop module (upright, at most 1280 on its long side and 720 on its short one, its own
// shape kept, a JPEG with no metadata at all), kept, and picked. The picker's own copy is deleted.
// 'cancelled' when nothing was picked; throws an Error with t('Couldn’t read that picture.')
export async function addOwnPicture(): Promise<'added' | 'cancelled'> {
  const key = identity()
  if (!key || ownPictures().length >= MAX_OWN) return 'cancelled'
  const result = await opened(
    'photo picker',
    () =>
      picker.launchImageLibraryAsync({
        mediaTypes: ['images'] as picker.MediaType[],
        allowsEditing: false,
        quality: 1,
        exif: false
      }),
    () => t('Capy couldn’t open your photos. Try again.')
  )
  if (!result || result.canceled || !result.assets?.length) return 'cancelled'
  const source = result.assets[0].uri
  const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
  const dir = dirOf(key)
  try {
    if (!dir.exists) dir.create({ intermediates: true })
    const target = new File(Paths.document, ROOT, key, id + '.jpg')
    await backdrop.preparePicture(source, target.uri, { longest: 1280, shortest: 720 })
    if (!target.exists) throw new Error('not written')
  } catch {
    throw new Error(t('Couldn’t read that picture.'))
  } finally {
    try {
      const copy = new File(source)
      if (copy.exists && source.includes('ImagePicker')) copy.delete()
    } catch {}
  }
  writeIndex(key, [...readIndex(key), { id, addedAt: Date.now() }].slice(-MAX_OWN))
  ownChanged()
  setPick({ mode: 'image', image: 'own:' + id })
  return 'added'
}

// ×: removed at once, no confirm; the one in use sets Background to Off
export function removeOwnPicture(id: string) {
  const key = identity()
  if (!key) return
  try {
    new File(Paths.document, ROOT, key, id + '.jpg').delete()
  } catch {}
  writeIndex(
    key,
    readIndex(key).filter((item) => item.id !== id)
  )
  ownChanged()
  if (pickNow.image === 'own:' + id) {
    settings.set(KEY, {
      ...pickNow,
      mode: pickNow.mode === 'image' ? 'off' : pickNow.mode,
      image: 'mist'
    })
  }
}

// Log out and erase (and a linked phone's Log out): this identity's pictures go from this phone
export function eraseOwnPictures(key: string) {
  if (!/^[0-9a-f]{16,128}$/.test(key)) return
  try {
    const dir = dirOf(key)
    if (dir.exists) dir.delete()
  } catch (err) {
    console.warn('background: erase', err)
  }
  if (pickNow.image.startsWith('own:')) {
    settings.set(KEY, {
      ...pickNow,
      mode: pickNow.mode === 'image' ? 'off' : pickNow.mode,
      image: 'mist'
    })
  }
  ownChanged()
}
