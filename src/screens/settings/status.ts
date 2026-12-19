// Your status (10.7): Active, Away, Busy or (1.0.12) Invisible, and only what you pick (Capy never
// works out or says on its own that someone is away: no idle time, background or lock feeds it).
// Picked in the status sheet (StatusSheet.tsx, opened from your avatar on Rooms and from Settings).
// The worker keeps the pick (it goes in the account, so every device of yours follows it) and says
// it back as { type: 'status', status, until, now }; a stored 'auto' from an older app reads as
// Active. Invisible is your online status hidden for as long as it lasts: the worker says no hello
// that names you, so the people in your rooms see you as not connected (no typing, no Seen) while
// your messages still go, and a call you join shows you to its room. Settings → Privacy's Online
// status switch is its lasting form (off is Invisible until you change it), as the desktop's
// status.js and settings/privacy.js have it.
import { useSyncExternalStore } from 'react'
import * as bus from '../../worker/bus'
import * as settings from '../../store/settings'
import { getMe, subscribe as onMe } from '../../store/me'

export type Status = 'active' | 'away' | 'busy' | 'invisible'
type Snapshot = { status: Status; until: number; now: Status }

const HOUR = 60 * 60 * 1000
const STATUSES: Status[] = ['active', 'away', 'busy', 'invisible']

// Only the four words: anything else (an older app's 'auto' among them) is Active
const known = (status: unknown): Status =>
  STATUSES.includes(status as Status) ? (status as Status) : 'active'

let state: Snapshot = { status: 'active', until: 0, now: 'active' }
let heard = false // the worker said the status since the account opened
const listeners = new Set<() => void>()

// What the worker says, heard from the moment the app loads
bus.on((message) => {
  if (message.type !== 'status') return
  const wasBusy = state.now === 'busy'
  state = {
    status: known(message.status),
    until: Number(message.until) || 0,
    now: known(message.now)
  }
  heard = true
  // Busy turns Do not disturb on: calls still ring, silently. It goes back to what it was when
  // Busy ends (the desktop's status.js, dndBeforeBusy kept across a restart)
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

// Before 1.0.12 Online status was this phone's own switch (`online`, which the worker still
// obeys). It is now Invisible's lasting form, which the account keeps: a phone that had it off
// takes Invisible until you change it, once its account is open, and only once the worker says
// Invisible is on does the old switch go back on, so nothing shows you in between (the desktop's
// status.js carryOver)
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

// bootSettings() calls it once: the status is only what is picked, so nothing starts but the
// carry-over of the old switch, once an account is open (a log out lets the next one say its own)
let started = false
export function start() {
  if (started) return
  started = true
  onMe(() => {
    if (!getMe()) heard = asked = false
    carryOver()
  })
}

// The pick; Away, Busy and Invisible last until changed or until they end
export function pick(status: Status, until = 0, lasts?: 'forever' | 'hour' | 'tomorrow') {
  // the option picked is kept with its end, so the sheet says what was picked, not a guess (P56)
  if (lasts) settings.set('statusLasts', { until, lasts })
  bus.send({ type: 'set-status', status, until })
}

export function current() {
  return state
}

// Whether you are Invisible now: the people in your rooms see you as not connected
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

// Until tomorrow, at nine in the morning
export function untilTomorrow() {
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  tomorrow.setHours(9, 0, 0, 0)
  return tomorrow.getTime()
}

// Which of the three a timed pick is on, read from the time left
export function lastsNow(snapshot: Snapshot): 'forever' | 'hour' | 'tomorrow' {
  if (snapshot.until === 0) return 'forever'
  const kept = settings.get('statusLasts')
  if (kept && kept.until === snapshot.until && ['hour', 'tomorrow'].includes(kept.lasts)) {
    return kept.lasts
  }
  // set on another device: what is left is all this phone knows
  return snapshot.until - Date.now() > 2 * HOUR ? 'tomorrow' : 'hour'
}
