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

export type Gate = { why: Why; reason: string; resolve: (ok: boolean) => void }

type State = {
  known: boolean
  method: Method
  bio: Kind
  pin: PinStatus | null
  locked: boolean
  choosing: 'offer' | 'unlock' | null
  away: boolean
  gate: Gate | null
}

let state: State = {
  known: false,
  method: 'off',
  bio: null,
  pin: null,
  locked: false,
  choosing: null,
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

export async function refresh() {
  const [pin, bio] = await Promise.all([pinStatus(), biometricKind()])
  const method = methodOf(pin, bio)
  update({ pin, bio, method, known: true, locked: method === 'off' ? false : state.locked })
  return method
}

export const lockOn = () => state.method !== 'off'

// iOS makes Capy inactive under the biometric prompt, which must neither cover the screen nor count as away
let asking = false

export async function askBiometric(reason: string, { forPin = false } = {}) {
  asking = true
  try {
    return await ask(reason, {
      biometricOnly: forPin,
      fallbackLabel: forPin ? t('Use PIN instead') : undefined
    })
  } finally {
    setTimeout(() => {
      asking = false
    }, 400)
  }
}

export function unlock() {
  update({ locked: false })
}

// an offer comes while Capy is open, so only the lock screen's own way in may unlock from it
export function choosePin(how: 'offer' | 'unlock') {
  update({ choosing: how })
}

export function doneChoosing() {
  if (!state.choosing) return
  update(state.choosing === 'offer' ? { choosing: null } : { choosing: null, locked: false })
}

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

export function cancelLock() {
  state.gate?.resolve(false)
}

let wired = false
let leftAt: number | null = null
let tripping = false
let earTrip = false

export function initLock() {
  if (wired) return
  wired = true
  refresh()
    .then((method) => update({ locked: method !== 'off' }))
    .catch(() => update({ known: true }))
  let picked = lockSetting()
  settings.subscribe(() => {
    const now = lockSetting()
    if (now === picked) return
    picked = now
    if (state.known) refresh().catch(() => {})
  })
  let before = me.snapshot()
  me.subscribe(() => {
    const now = me.snapshot()
    const signedIn = before.state !== 'boot' && before.me === null && now.me !== null
    before = now
    if (signedIn) update({ locked: false, choosing: null })
  })
  onPinReset((why) => {
    if (why === 'proof' && state.locked) update({ choosing: 'unlock' })
    refresh().catch(() => {})
  })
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
      update({
        away: false,
        locked: state.locked || relock,
        choosing: relock && state.choosing === 'offer' ? null : state.choosing
      })
      return
    }
    if (!tripping) {
      tripping = true
      earTrip = atEar()
    }
    if (next === 'background' && leftAt === null) leftAt = Date.now()
    if (earTrip) return
    if (state.method !== 'off') update({ away: true })
  })
}
