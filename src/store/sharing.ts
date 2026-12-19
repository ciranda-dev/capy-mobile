// Whether this phone shares its screen in a call right now (0.0.4 item 6; the call area's
// session sets it from the media's own word, src/media/screen.ts). The whole phone screen goes to
// the call while it lasts, so Capy's privacy screen holds on by itself (the desktop's 10.15 rule
// for a shared screen): room names and previews stay hidden in the list, search and pins, and the
// person's own switch is left as it is, and a meeting's reminder or a ring's notification names
// nobody and no room. Nothing is sent.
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

// fn() each time sharing starts or stops (what a notification may say follows it)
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
