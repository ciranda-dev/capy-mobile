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

export const BUNDLED: { id: backdrop.BundledPicture; name: string; thumbnail: number }[] =
  backdrop.pictures.map((picture) => ({
    id: picture.id,
    name: { mist: 'Mist', linen: 'Linen', lamp: 'Lamp light', dusk: 'Dusk' }[picture.id],
    thumbnail: picture.thumbnail
  }))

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

let holders = 0
let applied: { mode: backdrop.BackdropMode; picture: string | null } = {
  mode: 'off',
  picture: null
}
let applying: Promise<void> = Promise.resolve()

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

export function frameAllowed(frame: Uint8Array): boolean {
  return allowedFor(moduleModeOf(pickNow), applied.mode, frame)
}

function pictureOf(pick: BackgroundPick): backdrop.BackdropPicture | null {
  if (pick.mode !== 'image') return null
  if (backdrop.isBundled(pick.image)) return { bundled: pick.image }
  const file = ownFile(pick.image.slice(4))
  return file ? { uri: file.uri } : null
}

function apply(): Promise<void> {
  applying = applying.then(async () => {
    const pick = holders > 0 ? pickNow : DEFAULT_PICK
    const picture = pictureOf(pick)
    const mode = picture || pick.mode !== 'image' ? moduleModeOf(pick) : 'off'
    const ref = picture ? backdrop.pictureRef(picture) : null
    // a stopped engine resumes only on setEffect, so it is told again even with the same pick
    const stopped = statusNow.state === 'stopped'
    if (!stopped && applied.mode === mode && applied.picture === ref) return
    if (mode !== 'off' && !supported()) return
    try {
      await backdrop.setEffect(mode, picture)
      applied = { mode, picture: ref }
    } catch (err: any) {
      console.warn('background:', err?.code, err?.message)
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

let statusNow: BackgroundStatus = backdrop.status()
const statusListeners = new Set<() => void>()
const stopHandlers = new Set<(status: BackgroundStatus) => void>()
let verdicts: Partial<Record<backdrop.BackdropMode, number>> = {}

backdrop.onStatus((status) => {
  statusNow = status
  if ((status.state === 'on' || status.state === 'lower') && status.mode in verdicts) {
    const { [status.mode]: _passed, ...rest } = verdicts
    verdicts = rest
  }
  if (status.state === 'stopped') {
    for (const fn of [...stopHandlers]) {
      try {
        fn(status)
      } catch (err) {
        console.error('background: a stop handler', err)
      }
    }
    if (status.reason === 'too-slow') {
      verdicts = { ...verdicts, [status.mode]: status.p95Ms ?? 0 }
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

export function onStopped(fn: (status: BackgroundStatus) => void): () => void {
  stopHandlers.add(fn)
  return () => {
    stopHandlers.delete(fn)
  }
}

export function tooSlow(mode: backdrop.BackdropMode): number | null {
  const ms = verdicts[mode]
  return typeof ms === 'number' ? ms : null
}

export function useTooSlow(mode: backdrop.BackdropMode): number | null {
  useStatus()
  return tooSlow(mode)
}

export function stats() {
  return backdrop.stats()
}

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
  indexOf(key).writeSync(JSON.stringify(list.map(({ id, addedAt }) => ({ id, addedAt }))))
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
