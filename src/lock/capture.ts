// What a screen that shows the 24 words needs to know of the screen itself (M5): whether it is
// being recorded, mirrored, sent over AirPlay or remote-controlled right now (useCaptured), and,
// on an iPhone, that a screenshot was just taken (onScreenshot). iOS has no API that keeps a
// screenshot from being taken: expo-screen-capture's request to leave the window out of one (a
// secure layer) is honoured by some versions and not others, and isn't a promise of Apple's. So
// the words never rely on it alone. While the screen is captured they hide and Reveal waits, as
// Apple advises for what is sensitive ("Protecting sensitive content when screen sharing and remote
// control are active"); after a screenshot they hide and the page says what to do with it. The
// signal is the lock module's (modules/capy-lock CaptureWatch.swift): a build without it, or
// Android (FLAG_SECURE keeps the page out of screenshots and recordings), reads as not captured.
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

// The native signal is heard only while a screen listens (its OnStartObserving)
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

// True while the screen is being recorded, mirrored or shared
export function useCaptured() {
  return useSyncExternalStore(subscribe, () => captured)
}

// fn() each time iOS says a screenshot was taken while the screen that calls this is mounted
// (after the fact: nothing can stop one). Not on Android: the pages that use it keep out of
// screenshots there (FLAG_SECURE), and its screenshot callback asks for a permission Capy doesn't
// take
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
