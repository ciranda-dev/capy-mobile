/* global __DEV__ */
// Someone started a call in one of your rooms (2.3), the desktop's renderer/js/views/call/ring.js,
// its rules in lib/ringRules.ts: only a call that just started rings, once, for RING_FOR, and not
// with Do not disturb on or the room muted (Busy rings silently); the room keeps showing the call
// and its Join after that. A call you were in never rings again. 15.16: a call another device of
// yours is in never rings here: the card says, quietly, that your call is on another device, and a
// ring you answer there turns into that card. On a phone the ring is C1, full screen, with the
// desktop's chime looped (CapyRinger, as far as Silent mode, the ringer mode and Android's Do Not
// Disturb allow) and a notification while Capy is out of sight; all of it only while Capy runs
// (0.0.4, src/push: a closed iPhone's push only says a call started, and Android rings in the
// background while Stay connected keeps Capy running). 0.0.5: the vibration is JavaScript's
// (lib/ringBuzz.ts, a double buzz every loop of the chime) while Capy is in front, so it ships over
// the air and doesn't wait on Android's own "vibrate for calls" setting, which the ringer's
// ringtone vibration did; it still keeps quiet where the ringer says the phone is in Silent mode or
// Do Not Disturb.
import { AppState, Platform, Vibration, type AppStateStatus } from 'react-native'
import * as settings from '../../../store/settings'
import { get as pref } from '../../settings/prefs'
import { current as statusNow } from '../../settings/status'
import { lockOn } from '../../../lock/state'
import { getRoom } from '../../../store/rooms'
import { t } from '../../../i18n'
import { media } from '../media'
import { createSignal } from './store'
import { mineIn, onCall, peopleIn, who, type InCall } from './calls'
import {
  RING_FOR,
  callerOf,
  createRingRules,
  ringOutput,
  type Ringing as Rung
} from '../lib/ringRules'
import { createBuzzer, phoneLetsBuzz } from '../lib/ringBuzz'
import * as notice from './ringNotice'
import { isSharing } from '../../../store/sharing'

export type Ringing = Rung<InCall>
export { callerOf }

const busy = () => {
  try {
    return statusNow().now === 'busy'
  } catch {
    return false
  }
}

// Capy's Do not disturb (Busy turns it on, but a call still rings, silently) or the room muted
const quieted = (roomId: string) =>
  (pref('dnd') === true && !busy()) || (settings.get('mutedRooms') || []).includes(roomId)

const rules = createRingRules<InCall>({ now: Date.now, quieted })
export const signal = createSignal('ring')

let inCall: string | null = null // the call you're in (session.ts says)
let shownRing: Ringing | null = null // what the screens last drew
let timer: ReturnType<typeof setTimeout> | null = null
let timerFor = 0
let sounding: { id: number; stop: () => void; buzz: boolean } | null = null
const buzzer = createBuzzer({
  os: Platform.OS,
  vibrate: (pattern, repeat) =>
    pattern ? Vibration.vibrate(pattern, repeat) : Vibration.vibrate(),
  cancel: () => Vibration.cancel(),
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>)
})
let noticed = 0 // the ring the notification is up for
let front: AppStateStatus = AppState.currentState

export function ringingNow() {
  return rules.current()
}

// The session says which call you're in: that one never rings, and joining it stops the ring
export function setInCall(roomId: string | null) {
  inCall = roomId
  if (roomId) rules.changed(roomId, peopleIn(roomId), { here: true, mine: mineIn(roomId).length })
  sync()
}

let wired = false
export function init() {
  if (wired) return
  wired = true
  onCall((roomId, people) => {
    rules.changed(roomId, people, { here: roomId === inCall, mine: mineIn(roomId).length })
    sync()
  })
  AppState.addEventListener('change', (next) => {
    front = next
    sync()
  })
}

// Decline, Join, Not now, the call's end or RING_FOR: the ring goes
export function stop() {
  rules.stop()
  sync()
}

// Logged out: nothing rings for the rooms that were on screen
export function reset() {
  rules.reset()
  sync()
}

// What rings, plays, waits and is drawn follows the rules' ring
function sync() {
  const now = rules.current()
  // RING_FOR from when each ring (or quiet card) came up
  if ((now?.id ?? 0) !== timerFor) {
    if (timer) clearTimeout(timer)
    timer = null
    timerFor = now?.id ?? 0
    if (now) timer = setTimeout(() => rules.current()?.id === now.id && stop(), RING_FOR)
  }
  // the sound and the vibration, for a ring that isn't quiet, from its start to its end
  const loud = now && !now.quiet ? now : null
  if (sounding && sounding.id !== loud?.id) {
    sounding.stop()
    sounding = null
    buzzer.stop() // the ringer's stop cancels Android's vibration too: the next ring starts its own
  }
  if (loud && !sounding) {
    const id = loud.id
    const out = ringOutput({ quiet: false, sound: pref('sound') !== false, busy: busy() })
    const ring = media.tones.ring({
      sound: out.sound,
      vibrate: false, // the buzz below
      timeoutMs: RING_FOR,
      // its own end (RING_FOR on the native side), when this side's timer was held back
      ended: () => rules.current()?.id === id && stop()
    })
    // Sound off still vibrates, as a phone's Vibrate mode does; Busy and the quiet card don't
    sounding = { id, stop: ring.stop, buzz: out.vibrate && phoneLetsBuzz(ring.does.why) }
    // what the phone let it do (Android: Do Not Disturb, the ringer mode), for a check on a device
    if (__DEV__) {
      console.log('ring', loud.roomId.slice(0, 8), JSON.stringify(ring.does), 'buzz', sounding.buzz)
    }
  }
  // the vibration, from the ring's start to its end while Capy is in front (in the background
  // JavaScript's timers stop, and nothing would end Android's repeating one)
  if (sounding?.buzz && front !== 'background') buzzer.start()
  else buzzer.stop()
  // Capy out of sight while it rings: the notification says so, once a ring; back in front, or
  // once the ring is over, it goes
  const away = front === 'background'
  if (loud && away && noticed !== loud.id) {
    noticed = loud.id
    notice.show({ ...noticeOf(loud), roomId: loud.roomId })
  } else if (noticed && (!away || noticed !== loud?.id)) {
    noticed = 0
    notice.hide()
  }
  if (now !== shownRing) {
    shownRing = now
    signal.changed()
  }
}

// What the notification may say: "Capy" alone while Capy is locked (and nothing of a secure room),
// nobody and no room with the privacy screen on (10.15) or while you share your screen, else who
// is in the call and where
function noticeOf(ringing: Ringing): { title: string; body: string } {
  const room = getRoom(ringing.roomId)
  if (room?.secure) return { title: 'Capy', body: t('A call in a secure room') }
  if (lockOn()) return { title: 'Capy', body: '' }
  // 0.0.4 item 6: the phone's whole screen goes to a call while you share it, the shade too
  if (pref('privacyScreen') === true || isSharing()) return { title: t('Incoming call'), body: '' }
  const caller = ringing.others.length > 0 ? callerOf(ringing.others) : null
  // a name, never a #tag
  const name = (caller && who(ringing.roomId, caller.key).name) || t('Someone')
  return {
    title: t('{name} is in a call', { name }),
    body: t('{room} · call', { room: room?.name || t('A room') })
  }
}
