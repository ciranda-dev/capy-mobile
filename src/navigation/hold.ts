// The first run's last card stays up after the account opened: "You're in" after a link (M1·g) and
// "Recovery · Done" (M4·e) say where the rooms come from, and only their "Open Capy" goes into the
// app. While a screen holds, the navigator keeps the onboarding gate whatever the worker says of
// the identity; release() lets it go (also when the screen goes, by Cancel or Back)
import { useSyncExternalStore } from 'react'

let held = 0
const listeners = new Set<() => void>()

function tell() {
  for (const fn of listeners) fn()
}

// Returns its release, which only ever releases once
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
