/* global __DEV__ */
import { AppState, Platform, Vibration } from 'react-native'
import * as settings from '../../../store/settings'
import { get as pref } from '../../settings/prefs'
import { current as statusNow } from '../../settings/status'
import { lockOn } from '../../../lock/state'
import { getRoom, roomTitle } from '../../../store/rooms'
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

const quieted = (roomId: string) =>
  (pref('dnd') === true && !busy()) || (settings.get('mutedRooms') || []).includes(roomId)

const rules = createRingRules<InCall>({ now: Date.now, quieted })
export const signal = createSignal('ring')

let inCall: string | null = null
let shownRing: Ringing | null = null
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
let noticed = 0
let front = AppState.currentState
let rang: { roomId: string; at: number } | null = null

export function ringingNow() {
  return rules.current()
}

// a call joined from its ring is an incoming one, for the iPhone's Recents too
export function rangFor(roomId: string) {
  return rang?.roomId === roomId && Date.now() - rang.at < RING_FOR
}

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

export function stop() {
  rules.stop()
  sync()
}

export function reset() {
  rules.reset()
  sync()
}

// a VoIP push rang this call: the system's ring is the one heard
export function systemRang() {
  sync()
}

function sync() {
  const before = shownRing?.roomId
  const now = rules.current()
  if (now) rang = { roomId: now.roomId, at: Date.now() }
  // the caller hung up or the ring was let go, which no push tells the system's ring
  if (before && before !== now?.roomId) media.endSystemRing(before)
  // answered on another of your devices: the ring here turns quiet
  if (now?.quiet) media.endSystemRing(now.roomId)
  if ((now?.id ?? 0) !== timerFor) {
    if (timer) clearTimeout(timer)
    timer = null
    timerFor = now?.id ?? 0
    if (now) timer = setTimeout(() => rules.current()?.id === now.id && stop(), RING_FOR)
  }
  const loud = now && !now.quiet && !media.systemRings(now.roomId) ? now : null
  if (sounding && sounding.id !== loud?.id) {
    sounding.stop()
    sounding = null
    buzzer.stop()
  }
  if (loud && !sounding) {
    const id = loud.id
    const out = ringOutput({ quiet: false, sound: pref('sound') !== false, busy: busy() })
    const ring = media.tones.ring({
      sound: out.sound,
      vibrate: false,
      timeoutMs: RING_FOR,
      ended: () => rules.current()?.id === id && stop()
    })
    sounding = { id, stop: ring.stop, buzz: out.vibrate && phoneLetsBuzz(ring.does.why) }
    if (__DEV__) {
      console.log('ring', loud.roomId.slice(0, 8), JSON.stringify(ring.does), 'buzz', sounding.buzz)
    }
  }
  // in the background JavaScript's timers stop and nothing would end Android's repeating vibration
  if (sounding?.buzz && front !== 'background') buzzer.start()
  else buzzer.stop()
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

function noticeOf(ringing: Ringing): { title: string; body: string } {
  const room = getRoom(ringing.roomId)
  if (room?.secure) return { title: 'Capy', body: t('A call in a secure room') }
  if (lockOn()) return { title: 'Capy', body: '' }
  if (pref('privacyScreen') === true || isSharing()) return { title: t('Incoming call'), body: '' }
  const caller = ringing.others.length > 0 ? callerOf(ringing.others) : null
  const name = (caller && who(ringing.roomId, caller.key).name) || t('Someone')
  return {
    title: t('{name} is in a call', { name }),
    body: t('{room} · call', { room: (room && roomTitle(room)) || t('A room') })
  }
}
