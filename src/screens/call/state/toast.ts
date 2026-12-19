import { createSignal } from './store'

export type Toast = { id: number; text: string; until: number }

let items: Toast[] = []
let next = 1
export const signal = createSignal()

export function toast(text: string, ms = 4500) {
  if (!text) return
  const item = { id: next++, text, until: performance.now() + ms }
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
