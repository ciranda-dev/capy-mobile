import { useSyncExternalStore } from 'react'

let held = 0
const listeners = new Set<() => void>()

function tell() {
  for (const fn of listeners) fn()
}

export function hold() {
  held++
  tell()
  let done = false
  return () => {
    if (done) return
    done = true
    held = Math.max(0, held - 1)
    tell()
  }
}

export function useHeld() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    () => held > 0
  )
}
