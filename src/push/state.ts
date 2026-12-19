// Where the switch of notifications while Capy is closed (iOS) or Stay connected (Android) stands,
// for Settings → Notifications (src/screens/settings/Notifications.tsx): what the person sees under
// the switch comes from here, never from the pref alone
import { useSyncExternalStore } from 'react'

export type Status = 'unavailable' | 'off' | 'starting' | 'on' | 'stopping' | 'denied' | 'error'

let status: Status = 'off'
const listeners = new Set<() => void>()

export function current() {
  return status
}

export function setStatus(next: Status) {
  if (next === status) return
  status = next
  for (const fn of listeners) fn()
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function usePushStatus() {
  return useSyncExternalStore(subscribe, current)
}
