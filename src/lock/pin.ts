import * as bus from '../worker/bus'
import { native, type NativeAnswer, type NativeStatus } from './native'

export type Answer = {
  ok: boolean
  waitMs: number
  left: number
  broken?: boolean
  damaged?: boolean
  failed?: boolean
}

export type PinStatus = NativeStatus & { here: boolean }

const NONE: PinStatus = { set: false, broken: false, waitMs: 0, left: 5, here: false }
const FAILED: Answer = { ok: false, waitMs: 0, left: 0, failed: true }

export const isPin = (value: string) => /^[0-9]{6}$/.test(value)

function answerOf(raw: NativeAnswer | null | undefined): Answer {
  if (!raw || typeof raw !== 'object') return FAILED
  if (raw.broken === true) {
    return { ok: false, waitMs: 0, left: 0, broken: true, damaged: raw.damaged === true }
  }
  return {
    ok: raw.ok === true,
    waitMs: Math.max(0, Number(raw.waitMs) || 0),
    left: Math.max(0, Math.trunc(Number(raw.left) || 0))
  }
}

export const pinHere = () => native !== null

export async function pinStatus(): Promise<PinStatus> {
  if (!native) return NONE
  try {
    const raw = await native.status()
    return {
      set: raw.set === true,
      broken: raw.broken === true,
      damaged: raw.damaged === true,
      waitMs: Math.max(0, Number(raw.waitMs) || 0),
      left: Math.max(0, Math.trunc(Number(raw.left) || 0)),
      here: true
    }
  } catch {
    // an unreadable keystore reads as a damaged PIN: the phone's own lock stands in for it
    return { set: true, broken: true, damaged: true, waitMs: 0, left: 0, here: true }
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

export async function pinForget() {
  if (!native) return false
  try {
    return (await native.forget()) === true
  } catch {
    return false
  }
}

type ResetListener = (why: 'proof' | 'erased') => void
const resetListeners = new Set<ResetListener>()

export function onPinReset(fn: ResetListener) {
  resetListeners.add(fn)
  return () => {
    resetListeners.delete(fn)
  }
}

let wired = false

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
