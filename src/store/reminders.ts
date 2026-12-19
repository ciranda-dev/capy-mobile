// 0.0.4 (item 16; the desktop's js/reminders.js): where each identity stands on the path that
// comes after the first run (save the 24 words, Lock Capy, Add a device), kept in this phone's
// settings file, per identity key, as the desktop keeps it in localStorage:
//   nudges: identity key -> { since, devices, words, lock, device }   (src/lib/reminders.ts)
//   wordsShown: identity key -> when Settings → Recovery words last showed the words here
// An identity with no record (one from before 0.0.4, which saw its words in its first run) gets no
// card. Nothing of this goes to the worker, the account or any peer; a log out drops it with the
// words. The rules themselves are src/lib/reminders.ts, pure, for the tests.
import { useSyncExternalStore } from 'react'
import * as settings from './settings'
import {
  cleanRecord,
  putOffEntry,
  settleEntry,
  sawDevicesRecord,
  startRecord,
  neverShownOn,
  type Kind,
  type NudgeRecord
} from '../lib/reminders'

const all = (name: string): { [key: string]: unknown } => {
  const value = settings.get(name)
  return value && typeof value === 'object' ? value : {}
}

export function recordOf(key: string | null | undefined): NudgeRecord | null {
  if (typeof key !== 'string' || !key) return null
  return cleanRecord(all('nudges')[key])
}

function write(key: string, record: NudgeRecord) {
  settings.set('nudges', { ...all('nudges'), [key]: record })
}

// The path starts on this phone. words: 'new' (a new identity: the card comes with its first
// room), 'done' (the words were typed here: Recovery) or null (a linked phone, which has none). A
// record that is there already stays as it is
export function start(
  key: string | null | undefined,
  words: 'new' | 'done' | null,
  now = Date.now()
) {
  if (typeof key !== 'string' || !key || recordOf(key)) return
  write(key, startRecord(words, now))
}

// Later (7 days for the words' first, then 30), Don't remind me, done
export function putOff(key: string, kind: Kind, now = Date.now()) {
  const record = recordOf(key)
  if (record) write(key, putOffEntry(record, kind, now))
}

export function turnAway(key: string, kind: Kind) {
  const record = recordOf(key)
  if (record) write(key, settleEntry(record, kind, 'never'))
}

export function settle(key: string, kind: Kind) {
  const record = recordOf(key)
  if (record) write(key, settleEntry(record, kind, 'done'))
}

// The account's devices, as the worker last listed them
export function sawDevices(key: string | null | undefined, count: number, now = Date.now()) {
  const record = recordOf(key)
  if (!record || typeof key !== 'string') return
  const next = sawDevicesRecord(record, count, now)
  if (next !== record) write(key, next)
}

// Settings → Recovery words showed the words here
export function markShown(key: string | null | undefined, now = Date.now()) {
  if (typeof key !== 'string' || !key) return
  settings.set('wordsShown', { ...all('wordsShown'), [key]: now })
}

export function shownAt(key: string | null | undefined): number | null {
  if (typeof key !== 'string' || !key) return null
  const at = all('wordsShown')[key]
  return typeof at === 'number' && Number.isFinite(at) ? at : null
}

// A log out: the path goes with the words (the same words, typed again, start it as done)
export function forget(key: string | null | undefined) {
  if (typeof key !== 'string' || !key) return
  for (const name of ['nudges', 'wordsShown']) {
    const values = { ...all(name) }
    if (!(key in values)) continue
    delete values[key]
    settings.set(name, values)
  }
}

// Whether the words were never shown here, nor checked, on an identity whose path started here:
// what Log out warns of (checked: Recovery words' three-word check passed)
export function neverShown(key: string | null | undefined, checked: boolean) {
  return neverShownOn(recordOf(key), checked, shownAt(key))
}

// The identity's record, and a redraw when the settings change
export function useRecord(key: string | null | undefined) {
  return useSyncExternalStore(settings.subscribe, () =>
    JSON.stringify([all('nudges')[key || ''] ?? null, all('wordsShown')[key || ''] ?? null])
  )
}
