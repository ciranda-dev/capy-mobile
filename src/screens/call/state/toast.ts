// The call's short notices (the desktop's ui/toast.js): "Bruno muted you…", "The call filled up
// just before you…". Drawn by the call's overlay (overlays/CallOverlay.tsx) at the bottom of
// whatever screen is up, read out politely, gone after a few seconds
import { createSignal } from './store'

export type Toast = { id: number; text: string; until: number }

let items: Toast[] = []
let next = 1
export const signal = createSignal()

export function toast(text: string, ms = 4500) {
  if (!text) return
  const item = { id: next++, text, until: Date.now() + ms }
  items = [...items.filter((other) => other.text !== text), item].slice(-3)
  signal.changed()
  setTimeout(() => {
    items = items.filter((other) => other.id !== item.id)
    signal.changed()
  }, ms)
}

export function toasts() {
  return items
}
