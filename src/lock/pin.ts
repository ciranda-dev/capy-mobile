// The PIN of Lock Capy and the keystore's seal, from JavaScript's side (the desktop's
// bridge.pinStatus / pinSet / pinVerify / pinChange / pinRemove, electron/shell.js app:pin-*): the
// six digits go to the lock module (modules/capy-lock) and only { ok, waitMs, left } comes back; the
// record, its hash and its tries never reach JavaScript. Two more duties, both a computer's main
// process's:
//  - the worker's { type: 'pin-reset', why } (16e: another device approved, the 24 words checked,
//    or a Log out and erase finished) is the only thing that makes the record go (forget); a screen
//    hears it as onPinReset
//  - the worker's { type: 'seal', ref, op, text | sealed } (13.2, 1.0.12 16.1: a secure room's file,
//    a linked device's own key; 0.0.3: the 24 words, capy-worker's words.js) is answered with { type: 'sealed', ref, ok, sealed | text } from the
//    keystore's seal, or ok: false, 'unavailable', at once, where this build has none
import * as bus from '../worker/bus'
import { native, type NativeAnswer, type NativeStatus } from './native'

export type Answer = {
  ok: boolean
  waitMs: number
  left: number
  broken?: boolean
  failed?: boolean // the module couldn't check it (the keystore refused): nothing opened
}

export type PinStatus = NativeStatus & { here: boolean }

const NONE: PinStatus = { set: false, broken: false, waitMs: 0, left: 5, here: false }
const FAILED: Answer = { ok: false, waitMs: 0, left: 0, failed: true }

export const isPin = (value: string) => /^[0-9]{6}$/.test(value)

// What the module answered, read as the types it should be
function answerOf(raw: NativeAnswer | null | undefined): Answer {
  if (!raw || typeof raw !== 'object') return FAILED
  if (raw.broken === true) return { ok: false, waitMs: 0, left: 0, broken: true }
  return {
    ok: raw.ok === true,
    waitMs: Math.max(0, Number(raw.waitMs) || 0),
    left: Math.max(0, Math.trunc(Number(raw.left) || 0))
  }
}

// Whether this build keeps a PIN at all (the module is there)
export const pinHere = () => native !== null

export async function pinStatus(): Promise<PinStatus> {
  if (!native) return NONE
  try {
    const raw = await native.status()
    return {
      set: raw.set === true,
      broken: raw.broken === true,
      waitMs: Math.max(0, Number(raw.waitMs) || 0),
      left: Math.max(0, Math.trunc(Number(raw.left) || 0)),
      here: true
    }
  } catch {
    // The keystore can't be read right now: as a PIN that is set and can't be checked, so nothing
    // opens by mistake
    return { set: true, broken: true, waitMs: 0, left: 0, here: true }
  }
}

export async function pinSet(pin: string): Promise<{ ok: boolean }> {
  if (!native || !isPin(pin)) return { ok: false }
  try {
    return { ok: (await native.set(pin)).ok === true }
  } catch {
    return { ok: false }
  }
}

export async function pinVerify(pin: string): Promise<Answer> {
  if (!native) return FAILED
  try {
    return answerOf(await native.verify(pin))
  } catch {
    return FAILED
  }
}

export async function pinChange(current: string, next: string): Promise<Answer> {
  if (!native || !isPin(next)) return FAILED
  try {
    return answerOf(await native.change(current, next))
  } catch {
    return FAILED
  }
}

export async function pinRemove(current: string): Promise<Answer> {
  if (!native) return FAILED
  try {
    return answerOf(await native.remove(current))
  } catch {
    return FAILED
  }
}

// The worker's word that the PIN may go: why is 'proof' (a reset with proof: the lock screen opens
// and offers a new PIN) or 'erased' (this copy of the account is gone, and its PIN with it)
type ResetListener = (why: 'proof' | 'erased') => void
const resetListeners = new Set<ResetListener>()

export function onPinReset(fn: ResetListener) {
  resetListeners.add(fn)
  return () => {
    resetListeners.delete(fn)
  }
}

let wired = false

// Once per JavaScript load, before the worker starts (App.tsx): its seal requests come at boot
export function initPin() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.type === 'pin-reset') {
      const why = message.why === 'erased' ? 'erased' : message.why === 'proof' ? 'proof' : null
      if (!why) return
      const done = native ? native.forget().catch(() => false) : Promise.resolve(true)
      done.then(() => {
        for (const fn of resetListeners) fn(why)
      })
    } else if (message.type === 'seal') {
      answerSeal(message).catch(() => {})
    }
  })
}

async function answerSeal(message: bus.Message) {
  const ref = message.ref
  if (typeof ref !== 'number') return
  if (!native) {
    bus.send({ type: 'sealed', ref, ok: false, reason: 'unavailable' })
    return
  }
  try {
    if (message.op === 'seal' && typeof message.text === 'string') {
      const sealed = await native.seal(message.text)
      bus.send(
        sealed
          ? { type: 'sealed', ref, ok: true, sealed }
          : { type: 'sealed', ref, ok: false, reason: 'failed' }
      )
      return
    }
    if (message.op === 'open' && typeof message.sealed === 'string') {
      const text = await native.open(message.sealed)
      bus.send(
        typeof text === 'string'
          ? { type: 'sealed', ref, ok: true, text }
          : { type: 'sealed', ref, ok: false, reason: 'failed' }
      )
      return
    }
    bus.send({ type: 'sealed', ref, ok: false, reason: 'failed' })
  } catch {
    bus.send({ type: 'sealed', ref, ok: false, reason: 'failed' })
  }
}
