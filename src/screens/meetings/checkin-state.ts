import { t } from '../../i18n'
import type { Entry, Item } from './sane'
import { entriesOf, isClosed, meetingOf, myKey, person } from './state'
import { DAY } from './time'

export const MAX_FIELD = 600
export const MAX_LINES = 8
export const AHEAD = 2 * DAY
const MAX_PEOPLE = 200

export const FIELDS: ['yesterday' | 'today' | 'blockers', () => string][] = [
  ['yesterday', () => t('Yesterday')],
  ['today', () => t('Today')],
  ['blockers', () => t('Blockers')]
]

export function offers(item: Item | null) {
  return !!item && item.template === 'standup' && !item.cancelled
}

export function soon(item: Item, now = Date.now()) {
  return offers(item) && (!!item.callId || (item.start - now <= AHEAD && item.end > now - DAY))
}

export function isFilled(entry: Partial<Entry> | null | undefined) {
  return FIELDS.some(([field]) => typeof entry?.[field] === 'string' && entry[field] !== '')
}

export function mineOf(roomId: string, meetingId: string, occurrence: string) {
  const key = myKey()
  return key
    ? entriesOf(roomId, meetingId, occurrence).find((entry) => entry.key === key) || null
    : null
}

export function checkinDue(item: Item, now = Date.now()) {
  if (!soon(item, now) || item.end <= now) return false
  if (isClosed(item.roomId, item.meetingId, item.occurrence)) return false
  return !isFilled(mineOf(item.roomId, item.meetingId, item.occurrence))
}

export function progress(roomId: string, meetingId: string, occurrence: string) {
  const filled = new Map<string, Entry>()
  for (const entry of entriesOf(roomId, meetingId, occurrence)) {
    if (isFilled(entry)) filled.set(entry.key, entry)
  }
  const all = meetingOf(roomId, meetingId)?.rsvps
  const answers =
    all && Object.prototype.hasOwnProperty.call(all, occurrence) ? all[occurrence] : {}
  const going = Object.keys(answers)
    .filter((key) => answers[key] === 'yes')
    .slice(0, MAX_PEOPLE)
  const waiting = going.filter((key) => !filled.has(key))
  return { filled, going, waiting, complete: going.length > 0 && waiting.length === 0 }
}

export function ordered(roomId: string, filled: Map<string, Entry>) {
  const label = (key: string) => String(person(roomId, key).name || '').toLocaleLowerCase()
  return [...filled.keys()].sort((a, b) => label(a).localeCompare(label(b)) || (a < b ? -1 : 1))
}

export function summary(found: ReturnType<typeof progress>, { short = false } = {}) {
  const total = found.going.length
  const done = total - found.waiting.length
  if (short) {
    if (total > 0) return t('Check-in · {done} of {total}', { done, total })
    return t('Check-in · {count} in', { count: found.filled.size })
  }
  if (total > 0) return t('{done} of {total} going have filled theirs', { done, total })
  if (found.filled.size === 0) return t('Nobody has filled theirs yet')
  return found.filled.size === 1
    ? t('1 person has filled theirs')
    : t('{count} people have filled theirs', { count: found.filled.size })
}
