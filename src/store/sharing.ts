import { useSyncExternalStore } from 'react'

let sharing = false
const listeners = new Set<() => void>()

export function setSharing(next: boolean) {
  if (next === sharing) return
  sharing = next
  for (const fn of listeners) fn()
}

export function isSharing() {
  return sharing
}

export function onSharing(fn: () => void) {
  return subscribe(fn)
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function useSharing() {
  return useSyncExternalStore(subscribe, isSharing)
}
