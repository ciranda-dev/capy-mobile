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

export function start(
  key: string | null | undefined,
  words: 'new' | 'done' | null,
  now = Date.now()
) {
  if (typeof key !== 'string' || !key || recordOf(key)) return
  write(key, startRecord(words, now))
}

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

export function sawDevices(key: string | null | undefined, count: number, now = Date.now()) {
  const record = recordOf(key)
  if (!record || typeof key !== 'string') return
  const next = sawDevicesRecord(record, count, now)
  if (next !== record) write(key, next)
}

export function markShown(key: string | null | undefined, now = Date.now()) {
  if (typeof key !== 'string' || !key) return
  settings.set('wordsShown', { ...all('wordsShown'), [key]: now })
}

export function shownAt(key: string | null | undefined): number | null {
  if (typeof key !== 'string' || !key) return null
  const at = all('wordsShown')[key]
  return typeof at === 'number' && Number.isFinite(at) ? at : null
}

export function forget(key: string | null | undefined) {
  if (typeof key !== 'string' || !key) return
  for (const name of ['nudges', 'wordsShown']) {
    const values = { ...all(name) }
    if (!(key in values)) continue
    delete values[key]
    settings.set(name, values)
  }
}

export function neverShown(key: string | null | undefined, checked: boolean) {
  return neverShownOn(recordOf(key), checked, shownAt(key))
}

export function useRecord(key: string | null | undefined) {
  return useSyncExternalStore(settings.subscribe, () =>
    JSON.stringify([all('nudges')[key || ''] ?? null, all('wordsShown')[key || ''] ?? null])
  )
}
