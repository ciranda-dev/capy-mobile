// iOS can't block screenshots and expo-screen-capture's secure layer works only on some versions
import { useEffect, useSyncExternalStore } from 'react'
import { Platform } from 'react-native'
import * as ScreenCapture from 'expo-screen-capture'
import { native } from './native'

let captured = false
const listeners = new Set<() => void>()
let subscription: { remove(): void } | null = null

function set(next: boolean) {
  if (next === captured) return
  captured = next
  for (const fn of listeners) fn()
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  if (!subscription && native?.addListener && native.isCaptured) {
    try {
      subscription = native.addListener('onCapture', (event) => set(event?.captured === true))
      native.isCaptured().then(
        (now) => set(now === true),
        () => {}
      )
    } catch {
      subscription = null
    }
  }
  return () => {
    listeners.delete(fn)
    if (listeners.size === 0 && subscription) {
      subscription.remove()
      subscription = null
      captured = false
    }
  }
}

export function useCaptured() {
  return useSyncExternalStore(subscribe, () => captured)
}

export function useScreenshot(fn: () => void, on = true) {
  useEffect(() => {
    if (!on || Platform.OS !== 'ios') return
    let sub: { remove(): void } | null = null
    try {
      sub = ScreenCapture.addScreenshotListener(() => fn())
    } catch {
      sub = null
    }
    return () => sub?.remove()
  }, [fn, on])
}
