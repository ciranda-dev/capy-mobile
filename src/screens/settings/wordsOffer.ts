import { useSyncExternalStore } from 'react'
import * as bus from '../../worker/bus'

const HOUR = 60 * 60 * 1000
const CODE = /^[ybndrfg8ejkmcpqxot1uwisza345h769]{6}$/
const ID = /^[0-9a-f]{16}$/
const FAILED = 'Something went wrong. Try again.'
export const REPLACED = 'Another offer came in. Check who sends it and accept again.'

export type Offer = {
  state: string
  id: string
  from: { name: string; platform: string; code: string }
  expires: number
}

type Snapshot = { offer: Offer; failed: string }

export const NO_OFFER: Offer = {
  state: 'none',
  id: '',
  from: { name: '', platform: '', code: '' },
  expires: 0
}
let current: Snapshot = { offer: NO_OFFER, failed: '' }
const listeners = new Set<() => void>()

function set(next: Partial<Snapshot>) {
  current = { ...current, ...next }
  for (const fn of listeners) fn()
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '')
const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

export function offerOf(message: Record<string, unknown>, now = Date.now()): Offer {
  const from = (message.from && typeof message.from === 'object' ? message.from : {}) as Record<
    string,
    unknown
  >
  const code = text(from.code, 6)
  const id = text(message.id, 16)
  return {
    state: text(message.state, 20) || 'none',
    id: ID.test(id) ? id : '',
    from: {
      name: text(from.name, 100),
      platform: text(from.platform, 20),
      code: CODE.test(code) ? code : ''
    },
    expires: Math.min(number(message.expires), now + HOUR)
  }
}

export function offerPhaseOf(state: string) {
  if (state === 'offered') return 'asked'
  if (state === 'taking') return 'busy'
  if (state === 'taken') return 'done'
  if (['declined', 'expired', 'cancelled', 'failed'].includes(state)) return 'ended'
  return 'none'
}

bus.on((message) => {
  if (message.type === 'words-offer') {
    const offer = offerOf(message)
    const changed = offer.id !== current.offer.id || offer.state !== current.offer.state
    set({ offer, ...(changed ? { failed: '' } : {}) })
  } else if (
    message.type === 'error' &&
    ['words-offer-accept', 'words-offer-decline', 'get-words-offer'].includes(message.request)
  ) {
    if (message.request === 'words-offer-decline' && current.offer.state !== 'offered') return
    set({ failed: text(message.message, 300) || FAILED })
  } else if (message.type === 'identity' && message.state === 'none') {
    set({ offer: NO_OFFER, failed: '' })
  }
})

export function snapshot() {
  return current
}

export function useWordsOffer() {
  return useSyncExternalStore((fn) => {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  }, snapshot)
}

// the id noted before the lock: an offer that came in meanwhile is not the one the person read
export async function acceptAfter(gate: () => Promise<boolean>) {
  const asked = current.offer
  if (asked.state !== 'offered' || !asked.id) return false
  if (!(await gate())) return false
  const now = current.offer
  if (now.state !== 'offered') return false
  if (now.id !== asked.id) {
    set({ failed: REPLACED })
    return false
  }
  set({ failed: '' })
  bus.send({ type: 'words-offer-accept', id: asked.id })
  return true
}

export function declineOffer() {
  bus.send({ type: 'words-offer-decline' })
}

export function askOffer() {
  bus.send({ type: 'get-words-offer' })
}

export function forgetOffer() {
  set({ offer: NO_OFFER, failed: '' })
}
