import { useSyncExternalStore } from 'react'
import * as bus from '../../worker/bus'
import * as settings from '../../store/settings'
import { getMe, subscribe as onMe } from '../../store/me'
import { t, lang } from '../../i18n'
import { timeOf } from '../../store/format'

export type Status = 'active' | 'away' | 'busy' | 'invisible'
type Snapshot = { status: Status; until: number; now: Status; meeting: boolean }

const HOUR = 60 * 60 * 1000

export const MEETING = '📅'
const STATUSES: Status[] = ['active', 'away', 'busy', 'invisible']

const known = (status: unknown): Status =>
  STATUSES.includes(status as Status) ? (status as Status) : 'active'

let state: Snapshot = { status: 'active', until: 0, now: 'active', meeting: false }
let heard = false
const listeners = new Set<() => void>()

bus.on((message) => {
  if (message.type !== 'status') return
  const wasBusy = state.now === 'busy'
  state = {
    status: known(message.status),
    until: Number(message.until) || 0,
    now: known(message.now),
    meeting: message.meeting === true
  }
  heard = true
  const before = settings.get('dndBeforeBusy')
  if (state.now === 'busy' && !wasBusy) {
    if (before === null || before === undefined) {
      settings.set('dndBeforeBusy', settings.get('dnd') === true)
    }
    settings.set('dnd', true)
  } else if (state.now !== 'busy' && before !== null && before !== undefined) {
    settings.set('dnd', before === true)
    settings.set('dndBeforeBusy', null)
  }
  carryOver()
  for (const fn of listeners) fn()
})

let asked = false
function carryOver() {
  if (settings.get('online') !== false || !heard || !getMe()) return
  if (state.status === 'invisible') {
    settings.set('online', true)
    return
  }
  if (asked) return
  asked = true
  pick('invisible', 0)
}

let started = false
export function start() {
  if (started) return
  started = true
  onMe(() => {
    if (!getMe()) heard = asked = false
    carryOver()
  })
}

export function pick(status: Status, until = 0, lasts?: 'forever' | 'hour' | 'tomorrow') {
  if (lasts) settings.set('statusLasts', { until, lasts })
  bus.send({ type: 'set-status', status, until })
}

export function current() {
  return state
}

export function invisible() {
  return state.now === 'invisible'
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function useStatus() {
  return useSyncExternalStore(subscribe, current)
}

export function forAnHour() {
  return Date.now() + HOUR
}

export function untilTomorrow() {
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  tomorrow.setHours(9, 0, 0, 0)
  return tomorrow.getTime()
}

export function lastsNow(snapshot: Snapshot): 'forever' | 'hour' | 'tomorrow' {
  if (snapshot.until === 0) return 'forever'
  const kept = settings.get('statusLasts')
  if (kept && kept.until === snapshot.until && ['hour', 'tomorrow'].includes(kept.lasts)) {
    return kept.lasts
  }
  return snapshot.until - Date.now() > 2 * HOUR ? 'tomorrow' : 'hour'
}

export function untilLabel(clears: number) {
  const today = new Date(clears).toDateString() === new Date().toDateString()
  const day = today
    ? ''
    : new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short' }).format(
        clears
      ) + ' '
  return t('Until {time}', { time: day + timeOf(clears) })
}

export function shownStatus(person: { status?: unknown; clears?: number; meeting?: unknown }) {
  const over = !!person.clears && person.clears <= Date.now()
  if (typeof person.status === 'string' && person.status && !over) {
    return person.status.slice(0, 200)
  }
  return person.meeting === true ? MEETING + ' ' + t('In a meeting') : ''
}
