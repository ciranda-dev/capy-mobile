// A QR code reads best on a bright screen that stays on: while the Invite sheet is open and Capy is
// in front, the screen goes to full brightness and is kept awake; both are undone when the sheet
// closes or Capy leaves the front. iOS: setBrightnessAsync changes the screen's own brightness
// (until the phone locks), so the one it had is put back; Android: it overrides only this
// activity's, which restoreSystemBrightnessAsync gives back to the system. Capy never touches the
// system's brightness setting (no WRITE_SETTINGS: app.json blocks it). `bright` says whether the
// screen really is up, for the line that says so. Source: Expo's expo-brightness and
// expo-keep-awake docs (the Pear docs don't cover it).
import { useEffect, useState } from 'react'
import { AppState, Platform } from 'react-native'
import * as Brightness from 'expo-brightness'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'

const TAG = 'capy-invite-qr'

export function useBrightScreen(on: boolean) {
  const [bright, setBright] = useState(false)
  useEffect(() => {
    if (!on) return
    let alive = true
    let raised = false
    let before: number | null = null
    // one step at a time, so a quick close never lands before the raise it undoes
    let steps = Promise.resolve()
    const step = (fn: () => Promise<void>) => {
      steps = steps.then(fn).catch(() => {})
    }
    const raise = () =>
      step(async () => {
        if (raised || !alive || !(await Brightness.isAvailableAsync())) return
        if (Platform.OS === 'ios') before = await Brightness.getBrightnessAsync()
        await Brightness.setBrightnessAsync(1)
        raised = true
        if (alive) setBright(true)
      })
    const lower = () =>
      step(async () => {
        if (!raised) return
        raised = false
        if (alive) setBright(false)
        if (Platform.OS === 'android') await Brightness.restoreSystemBrightnessAsync()
        else if (before !== null) await Brightness.setBrightnessAsync(before)
      })
    activateKeepAwakeAsync(TAG).catch(() => {})
    if (AppState.currentState === 'active') raise()
    const sub = AppState.addEventListener('change', (state) =>
      state === 'active' ? raise() : lower()
    )
    return () => {
      sub.remove()
      lower()
      alive = false
      deactivateKeepAwake(TAG).catch(() => {})
    }
  }, [on])
  return bright
}
