// Android: Stay connected in the background (mobile 0.0.4, item 17), on unless the person turns it
// off in Settings → Notifications; it starts once Android's notification permission is given. Holepunch's advice for Android (mafintosh, as Keet has it): a
// wakelock behind a setting. modules/capy-stay runs a foreground service with a partial wakelock,
// so the worker in this process stays connected to the rooms' peers and ./background.ts posts the
// messages that come as local notifications (calls ring as they do with Capy open,
// screens/call/state/ring.ts). Nothing goes to Google or any server: Capy has no Firebase on
// Android. It starts only with Capy in front (Android's rule), so a restart or a force stop leaves
// it off until Capy is opened again. While the service runs, the worker isn't suspended with Capy
// in the back (src/worker/worklet.ts keepWorkerWhile): in 0.0.4 it was, a few seconds after Capy
// left the screen, so the service kept an idle process alive and nothing ever came. Source: Expo's
// expo-notifications docs (getPermissionsAsync, requestPermissionsAsync: Android 13's notification
// permission); Android's foreground services docs (no start from the background since Android 12).
import { AppState } from 'react-native'
import * as Notifications from 'expo-notifications'
import * as settings from '../store/settings'
import * as me from '../store/me'
import { get as pref, set as setPref } from '../screens/settings/prefs'
import { t, lang } from '../i18n'
import { keepWorkerWhile, refreshWorklets } from '../worker/worklet'
import { stay } from './native'
import { setStatus, current, subscribe as onStatus } from './state'
import { messagesChannel } from './channel'

let wired = false
let startedIn = '' // the language the running service's words are in
let asked = false // Android's notification permission asked for the switch's default this run

export function available() {
  return !!stay
}

export function init() {
  if (wired) return
  wired = true
  if (!available()) {
    setStatus('unavailable')
    return
  }
  setStatus('off')
  // The worker stays connected in the background while the service runs, and is suspended again
  // as soon as it doesn't
  keepWorkerWhile(staying)
  onStatus(refreshWorklets)
  if (pref('stayConnected') === true) begin().catch(() => {})
  // Back in front after Android stopped it (or a start it refused), or the language changed while
  // it runs: started again
  AppState.addEventListener('change', (state) => {
    if (state === 'active' && pref('stayConnected') === true) begin().catch(() => {})
  })
  settings.subscribe(() => {
    if (pref('stayConnected') === true && current() === 'on' && startedIn !== lang) {
      begin().catch(() => {})
    }
  })
  // Logged out (not the boot before the worker says who, nor words the keychain didn't open);
  // signed in with the switch on: started, Android 13's permission asked first if it never was
  // (once a run). A first run whose permission was there before (Android 12 and older have none to
  // ask; or given earlier) starts the service at boot and stops it when the worker says nobody is
  // signed in yet: it starts again here, at sign-in (0.0.4's language listener above restarted it
  // at once, by accident, when the stop wrote the switch's default back; it now waits for a
  // language change)
  me.subscribe(() => {
    const { state, wordsLocked } = me.snapshot()
    if (state === 'none' && !wordsLocked && pref('stayConnected') === true && current() !== 'off') {
      turnOff()
      setPref('stayConnected', true) // its default again for whoever signs in next
    }
    const now = current()
    if (state === 'ready' && pref('stayConnected') === true && now !== 'on' && now !== 'starting') {
      Notifications.getPermissionsAsync()
        .then((permission) => {
          if (permission.granted) return begin()
          if (asked || !permission.canAskAgain) return
          asked = true
          return turnOn()
        })
        .catch(() => {})
    }
  })
}

export async function turnOn() {
  if (!available()) return setStatus('unavailable')
  setStatus('starting')
  await messagesChannel().catch(() => {}) // Android 13 asks only once a channel exists
  let permission = await Notifications.getPermissionsAsync()
  if (!permission.granted && permission.canAskAgain) {
    permission = await Notifications.requestPermissionsAsync()
  }
  if (!permission.granted) {
    setPref('stayConnected', false)
    return setStatus('denied')
  }
  setPref('stayConnected', true)
  await begin()
}

export function turnOff() {
  if (!available()) return
  setStatus('stopping')
  setPref('stayConnected', false)
  startedIn = ''
  try {
    stay!.stop()
  } catch {}
  setStatus('off')
}

async function begin() {
  const permission = await Notifications.getPermissionsAsync()
  if (!permission.granted) return setStatus('denied')
  // Android refuses a foreground service's start from the background: tried again in front
  if (AppState.currentState === 'background') return
  let ok = false
  try {
    ok = stay!.start(
      t('Capy is connected'),
      t('Messages and calls reach you in the background'),
      t('Connected in the background')
    )
  } catch {
    ok = false
  }
  // Refused (Capy not in front after all): the switch says so and the person's choice stays, so the
  // next time Capy is in front it starts
  if (!ok) return setStatus('error')
  startedIn = lang
  setStatus('on')
}

// Whether the service runs now (background.ts posts only then)
export function staying() {
  try {
    return pref('stayConnected') === true && !!stay && stay.running()
  } catch {
    return false
  }
}
