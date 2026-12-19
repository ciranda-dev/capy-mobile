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
let startedIn = ''
let asked = false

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
  keepWorkerWhile(staying)
  onStatus(refreshWorklets)
  if (pref('stayConnected') === true) begin().catch(() => {})
  AppState.addEventListener('change', (state) => {
    if (state === 'active' && pref('stayConnected') === true) begin().catch(() => {})
  })
  settings.subscribe(() => {
    if (pref('stayConnected') === true && current() === 'on' && startedIn !== lang) {
      begin().catch(() => {})
    }
  })
  me.subscribe(() => {
    const { state, wordsLocked } = me.snapshot()
    if (state === 'none' && !wordsLocked && pref('stayConnected') === true && current() !== 'off') {
      turnOff()
      setPref('stayConnected', true)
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
  await messagesChannel().catch(() => {}) // Android 13 shows the notification prompt only once a channel exists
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
  if (!ok) return setStatus('error')
  startedIn = lang
  setStatus('on')
}

export function staying() {
  try {
    return pref('stayConnected') === true && !!stay && stay.running()
  } catch {
    return false
  }
}
