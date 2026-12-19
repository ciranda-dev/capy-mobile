// Lock Capy on this phone (15.14, 1.0.12 16d/16e): which lock applies, whether
// Capy is locked now, and the asks a screen makes of the lock before something as strong as the
// words (the words themselves, a new device's link, an Accept). The lock that applies: a PIN that
// the lock module keeps first, whatever the settings file says (clearing it can't turn a PIN off),
// then Face ID / the fingerprint where the phone has one and it was picked, else none (the
// desktop's lock.js lockMethod). Capy locks when it opens and when it comes back from the
// background after Settings' "Ask again after"; while it is away the screen is covered, so the app
// switcher shows nothing of the rooms. LockScreen.tsx draws all of it.
import { AppState, type AppStateStatus } from 'react-native'
import { useSyncExternalStore } from 'react'
import * as settings from '../store/settings'
import * as me from '../store/me'
import { get, lockSetting } from '../screens/settings/prefs'
import { ask, biometricKind, type Kind } from '../screens/settings/parts/biometrics'
import { t } from '../i18n'
import { atEar, backFromEar, onAway as onEarAway } from '../media/ear'
import { onPinReset, pinStatus, type PinStatus } from './pin'
import type { Why } from './words'

export type Method = 'off' | 'biometric' | 'pin'

// An ask of the lock that a screen waits for: why (the line under the title, for the face and for
// the PIN), and its answer
export type Gate = { why: Why; reason: string; resolve: (ok: boolean) => void }

type State = {
  known: boolean // the lock module and the biometrics have answered once
  method: Method
  bio: Kind // what the phone has: 'face', 'touch', 'fingerprint' or null
  pin: PinStatus | null
  locked: boolean // the lock screen is up
  choosing: boolean // a reset went through: "Choose a new PIN" is up (Capy is open under it)
  away: boolean // Capy isn't in front: the cover is up
  gate: Gate | null
}

let state: State = {
  known: false,
  method: 'off',
  bio: null,
  pin: null,
  locked: false,
  choosing: false,
  away: false,
  gate: null
}
const listeners = new Set<() => void>()

function update(next: Partial<State>) {
  state = { ...state, ...next }
  for (const fn of listeners) fn()
}

export function snapshot() {
  return state
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function useLock() {
  return useSyncExternalStore(subscribe, snapshot)
}

function methodOf(pin: PinStatus, bio: Kind): Method {
  if (pin.set) return 'pin'
  if (lockSetting() === 'biometric' && bio) return 'biometric'
  return 'off'
}

// Reads the lock module and the biometrics again (after a PIN was set, changed or removed, a
// setting changed, a reset)
export async function refresh() {
  const [pin, bio] = await Promise.all([pinStatus(), biometricKind()])
  const method = methodOf(pin, bio)
  update({ pin, bio, method, known: true, locked: method === 'off' ? false : state.locked })
  return method
}

// Whether the lock is on now: notifications say only "Capy" then
export const lockOn = () => state.method !== 'off'

// The biometric prompt we opened is up: iOS makes Capy inactive under it, which must neither
// cover the screen nor count as time away
let asking = false

// 'ok', 'fallback' (the prompt's "Use PIN instead") or 'failed'
export async function askBiometric(reason: string, { forPin = false } = {}) {
  asking = true
  try {
    return await ask(reason, {
      biometricOnly: forPin,
      fallbackLabel: forPin ? t('Use PIN instead') : undefined
    })
  } finally {
    // the prompt's own fade back to Capy settles first
    setTimeout(() => {
      asking = false
    }, 400)
  }
}

export function unlock() {
  update({ locked: false })
}

// A reset with proof went through and the PIN is gone: Capy opens and offers a new one
export function doneChoosing() {
  update({ choosing: false, locked: false })
}

// Asks the lock before something as strong as the words: true once the face, the finger or the
// PIN said it's you, at once when no lock is on. The biometric lock asks the system's prompt (the
// phone's passcode as its fallback); a PIN's lock asks the face first and the PIN on request, on
// the lock screen in its gate form (LockScreen.tsx)
export async function askLock(why: Why, reason: string): Promise<boolean> {
  const method = state.known ? state.method : await refresh()
  if (method === 'off') return true
  if (method === 'biometric') return (await askBiometric(reason)) === 'ok'
  return new Promise<boolean>((resolve) => {
    state.gate?.resolve(false)
    update({
      gate: {
        why,
        reason,
        resolve: (ok) => {
          update({ gate: null })
          resolve(ok)
        }
      }
    })
  })
}

// The screen that asked went away (Back, a tab): its question goes with it, as a no
export function cancelLock() {
  state.gate?.resolve(false)
}

let wired = false
let leftAt: number | null = null
// This trip away from the front has begun (tripping), with the phone at the ear (earTrip, handset
// mode)
let tripping = false
let earTrip = false

// Once per JavaScript load (App.tsx): Capy opens locked when a lock is on
export function initLock() {
  if (wired) return
  wired = true
  refresh()
    .then((method) => update({ locked: method !== 'off' }))
    .catch(() => update({ known: true }))
  // Only a change of the lock's own setting reads the lock again (the store tells every change)
  let picked = lockSetting()
  settings.subscribe(() => {
    const now = lockSetting()
    if (now === picked) return
    picked = now
    if (state.known) refresh().catch(() => {})
  })
  // A sign-in during this run opens the lock (the person just proved it with the words or a link,
  // as the desktop's main does); the worker's first word at boot never does
  let before = me.snapshot()
  me.subscribe(() => {
    const now = me.snapshot()
    const signedIn = before.state !== 'boot' && before.me === null && now.me !== null
    before = now
    if (signedIn) update({ locked: false, choosing: false })
  })
  // A reset with proof: the PIN is gone, Capy opens and offers a new one (M5·j); an erase: it went
  // with this copy of the account
  onPinReset((why) => {
    if (why === 'proof' && state.locked) update({ choosing: true })
    refresh().catch(() => {})
  })
  // Handset mode (0.0.11, media/ear.ts): Android stops Capy's screen while the proximity sensor
  // has it off at your ear in a call, which is no time away: nobody can see or touch it, and it
  // comes back by itself as the phone comes away (Capy in front again right after: backFromEar).
  // The phone sleeping meanwhile (its power button), another app coming up or the sensor failing
  // makes it a trip like any other, counted from its start; so does a return that came later
  onEarAway(() => {
    if (!earTrip) return
    earTrip = false
    if (state.method !== 'off') update({ away: true })
  })
  AppState.addEventListener('change', (next: AppStateStatus) => {
    if (asking) return
    if (next === 'active') {
      const fromEar = earTrip && backFromEar()
      const at = fromEar ? null : leftAt
      leftAt = null
      tripping = false
      earTrip = false
      const after = Number(get('lockAfter'))
      const away = at !== null ? Date.now() - at : 0
      const relock =
        state.method !== 'off' && at !== null && away >= (after >= 0 ? after : 60) * 1000
      update({ away: false, locked: state.locked || relock })
      return
    }
    if (!tripping) {
      tripping = true
      earTrip = atEar()
    }
    // The app switcher's card is taken while Capy is inactive: cover it then too, but time away
    // counts only from the background
    if (next === 'background' && leftAt === null) leftAt = Date.now()
    if (earTrip) return
    if (state.method !== 'off') update({ away: true })
  })
}
