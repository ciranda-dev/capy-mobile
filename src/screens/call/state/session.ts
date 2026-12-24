import { Platform } from 'react-native'
import { StackActions } from '@react-navigation/native'
import * as ScreenCapture from 'expo-screen-capture'
import * as bus from '../../../worker/bus'
import { navigate, navigationRef } from '../../../navigation'
import { getMe } from '../../../store/me'
import { getRoom, roomTitle } from '../../../store/rooms'
import { get as pref } from '../../settings/prefs'
import { lockOn } from '../../../lock/state'
import * as settings from '../../../store/settings'
import { t } from '../../../i18n'
import { createSignal } from './store'
import { signal } from './sessionSignal'
import * as perf from '../../../lib/perf'
import * as calls from './calls'
import * as ring from './ring'
import { toast } from './toast'
import { media, type Call, type Facing, type Preview } from '../media'
import { asr } from '../ai'
import type { Reading } from '../lib/connection'
import { isReaction } from '../lib/reactions'
import { aloneIn } from '../lib/devices'
import { startNotesDoc, stopNotesDoc } from './sharedNotes'
import * as agenda from './agenda'
import * as polls from './polls'
import * as questions from './questions'
import * as round from './round'
import * as deck from './deck'
import * as canvas from './canvas'
import * as ink from './ink'
import { startMedia, stopMedia } from './callMedia'
import { startRingback, endRingback, setPresent, chimeFor, noticeFor } from './ringback'
import { startNetTest, stopNetTest } from './netTest'
import { expectControl } from './controls'

export const useSession = () => signal.use()
export const insightsSignal = createSignal('insights')
export const tickSignal = createSignal('tick')

const CAPTION_FRESH = 20000
const SHOW_CAPTION = 8000
const FLOAT_FOR = 2600
const FLOATING = 24
export const START_ALONE = 'Start the call when someone else is here'

type Meeting = { meetingId: string; occurrence: string; title?: string } | null
export type Segment = { key: string; startMs: number; endMs: number; text: string; lang?: string }
export type Mark = {
  kind: 'decision' | 'task' | 'question'
  id: string
  momentMs: number
  text: string
  by: string
}
export type Float = { id: number; key: string | null; emoji: string; name: string; at: number }
type Caption = { key: string; id: number; text: string; at: number }
export type PanelTab =
  'agenda' | 'notes' | 'transcript' | 'messages' | 'polls' | 'questions' | 'insights' | 'captions'

type Lobby = { roomId: string; camera: boolean; meeting: Meeting; huddle: boolean }

type JoinOptions = {
  muted: boolean
  camera: boolean
  facing: Facing
  preview: Preview | null
  audioOnly?: boolean
  micBlocked?: boolean
}

export const state = {
  lobby: null as Lobby | null,
  roomId: null as string | null,
  joinedAt: 0,
  waiting: false,
  rangOut: false,
  insights: null as any,
  live: { callId: null as string | null, segments: [] as Segment[], marks: [] as Mark[] },
  panelOpen: false,
  panelTab: 'transcript' as PanelTab,
  shown: false,
  floats: [] as Float[],
  captions: new Map<string, Caption>(),
  netReading: null as Reading | null,
  pinned: null as string | null
}

const captioned = new Set<string>()
let ticker: ReturnType<typeof setInterval> | null = null
let floatId = 1
let transcript: { stop(): Promise<void> } | null = null

function secureOf(roomId: string | null | undefined) {
  return roomId ? getRoom(roomId)?.secure || null : null
}

function someoneElseOnline(roomId: string) {
  const room = getRoom(roomId)
  if (!room) return false
  for (const person of room.members.values()) {
    if (person.online && !person.me && !person.left) return true
  }
  return false
}

export function openCall(
  roomId: string,
  {
    camera = false,
    meeting = null,
    huddle = false
  }: { camera?: boolean; meeting?: Meeting; huddle?: boolean } = {}
) {
  if (state.roomId === roomId) return showCall()
  perf.begin('call')
  if (lobbyAlone(roomId)) {
    toast(t('Start the call when someone else is here'))
    return
  }
  const full = calls.fullOf(roomId)
  if (full) return toast(t('This call is full · {count} of {limit}', full))
  state.lobby = { roomId, camera, meeting, huddle }
  signal.changed()
  navigate('call.Lobby', { roomId })
}

export function lobbyAlone(roomId: string) {
  return !!secureOf(roomId) && calls.othersIn(roomId).length === 0 && !someoneElseOnline(roomId)
}

export function closeLobby() {
  if (!state.lobby) return
  state.lobby = null
  signal.changed()
}

export function cancelLobby() {
  closeLobby()
  if (navigationRef.isReady() && navigationRef.canGoBack()) navigationRef.goBack()
}

export function joinFromLobby(opts: JoinOptions) {
  const lobby = state.lobby
  if (!lobby) return false
  perf.mark('join pressed')
  const full = calls.fullOf(lobby.roomId)
  if (full) {
    toast(t('This call is full · {count} of {limit}', full))
    return false
  }
  if (lobbyAlone(lobby.roomId)) return false
  state.lobby = null
  perf.sync('open the call', () => open(lobby.roomId, opts, lobby.meeting, lobby.huddle))
  if (navigationRef.isReady()) {
    navigationRef.dispatch(StackActions.replace('call.Call', { roomId: lobby.roomId }))
  }
  perf.mark('call screen asked for')
  return true
}

function open(roomId: string, options: JoinOptions, meeting: Meeting, huddle: boolean) {
  if (state.roomId === roomId) return
  if (state.roomId) leave({ quiet: true })
  state.roomId = roomId
  state.joinedAt = Date.now()
  state.insights = null
  state.live = { callId: null, segments: [], marks: [] }
  state.captions.clear()
  state.floats = []
  state.pinned = null
  state.panelOpen = false
  state.panelTab = meeting ? 'agenda' : secureOf(roomId) ? 'insights' : 'transcript'
  state.waiting = aloneIn(calls.othersIn(roomId).length, calls.mineIn(roomId).length)
  state.rangOut = false
  setPresent(calls.othersIn(roomId))
  captioned.clear()
  // before the ring lets go: a ring the system shows for this room is answered, not ended
  if (!secureOf(roomId)) {
    media.reportCall(roomId, callName(roomId), options.camera, ring.rangFor(roomId))
  }
  ring.setInCall(roomId)
  deck.follow(roomId)
  questions.follow(roomId)
  if (secureOf(roomId)) guard(true)
  bus.send(
    meeting
      ? {
          type: 'join-call',
          roomId,
          meeting: { meetingId: meeting.meetingId, occurrence: meeting.occurrence }
        }
      : huddle && calls.peopleIn(roomId).length === 0 && calls.mineIn(roomId).length === 0
        ? { type: 'join-call', roomId, huddle: true }
        : { type: 'join-call', roomId }
  )
  const callId = calls.callIdOf(roomId)
  if (callId) {
    startNotesDoc(roomId, callId)
    bus.send({ type: 'get-notes', roomId, callId })
  }
  if (state.waiting) {
    startRingback(() => {
      state.rangOut = true
      signal.changed()
    })
  }
  ticker = setInterval(tick, 1000)
  state.netReading = null
  startNetTest(roomId, (reading) => {
    state.netReading = reading
    signal.changed()
  })
  if (asr.transcribing() && !secureOf(roomId)) asr.prepare()
  startMedia(roomId, options, (started) => transcribe(roomId, started))
  signal.changed()
}

function callName(roomId: string) {
  if (pref('privacyScreen') === true || lockOn()) return 'Capy'
  const room = getRoom(roomId)
  return (room && roomTitle(room)) || t('A room')
}

// answered on the lock screen or in the system's call screen: straight into the call
export function answer(roomId: string) {
  if (state.roomId === roomId) return showCall()
  const full = calls.fullOf(roomId)
  // a caller who hung up meanwhile: joining would start a new call and ring everyone
  if (full || lobbyAlone(roomId) || calls.othersIn(roomId).length === 0) {
    media.reportEnded()
    if (full) toast(t('This call is full · {count} of {limit}', full))
    return
  }
  if (state.lobby) closeLobby()
  if (ring.ringingNow()?.roomId === roomId) ring.stop()
  const muted = media.takeSystemMute() === true
  open(roomId, { muted, camera: false, facing: 'front', preview: null }, null, false)
  showCall()
}

function transcribe(roomId: string, call: Call) {
  if (secureOf(roomId)) return
  transcript = asr.start({
    roomId,
    callId: () => calls.callIdOf(roomId),
    clock: () => Date.now() - (calls.beganOf(roomId) ?? callStart()),
    call,
    onSegment: (segment) => {
      const me = getMe()
      if (!me || !segment.text) return
      captioned.add(me.key + ':' + segment.startMs)
      showCaption({ key: me.key, id: segment.startMs, text: segment.text, at: Date.now() })
    }
  })
}

export function setShown(shown: boolean) {
  if (state.shown === shown) return
  state.shown = shown
  signal.changed()
}

export function showCall() {
  if (!state.roomId) return
  navigate('call.Call', { roomId: state.roomId })
}

export function minimize() {
  const roomId = state.roomId
  if (!roomId) return
  if (navigationRef.isReady() && navigationRef.canGoBack()) navigationRef.goBack()
  else navigate('chat.Chat', { roomId })
}

export function leave(options: { quiet?: boolean; tell?: boolean; toChat?: boolean } = {}) {
  const { quiet = false, tell = true } = options
  const toChat = options.toChat ?? tell
  const roomId = state.roomId
  if (!roomId) return
  perf.end('left the call')
  state.roomId = null
  state.panelOpen = false
  state.insights = null
  state.captions.clear()
  state.floats = []
  state.netReading = null
  state.shown = false
  setPresent([])
  endRingback()
  if (ticker) clearInterval(ticker)
  ticker = null
  stopNetTest()
  if (tell) bus.send({ type: 'leave-call', roomId })
  transcript?.stop().catch(() => {})
  transcript = null
  stopMedia()
  media.reportEnded()
  stopNotesDoc()
  round.drop(roomId)
  polls.drop(roomId)
  deck.follow(null)
  questions.follow(null)
  canvas.stop()
  ink.leave()
  ring.setInCall(null)
  guard(false)
  if (!quiet) media.tones.chime('leave')
  signal.changed()
  if (navigationRef.isReady()) {
    const route = navigationRef.getCurrentRoute()
    if (route?.name === 'call.Call') {
      if (toChat) navigationRef.dispatch(StackActions.replace('chat.Chat', { roomId }))
      else if (navigationRef.canGoBack()) navigationRef.goBack()
    }
  }
}

export function endForEveryone() {
  const roomId = state.roomId
  if (!roomId) return
  bus.send({ type: 'end-call', roomId })
  leave({ tell: false, toChat: true })
}

export function amOwner(roomId = state.roomId) {
  const room = roomId ? getRoom(roomId) : null
  if (!room) return false
  for (const person of room.members.values()) {
    if (person.me && (person.role === 'owner' || person.role === 'admin')) return true
  }
  return false
}

export function runsFor(key: string, roomId = state.roomId) {
  const member = roomId ? getRoom(roomId)?.members.get(key) : null
  return !!member?.runs
}

export function control(key: string, action: 'mute' | 'lower' | 'remove') {
  const roomId = state.roomId
  if (!roomId) return
  bus.send({ type: 'call-control', roomId, key, action })
  const name = calls.nameOf(roomId, key)
  if (action === 'mute') toast(t('Asked {name}’s Capy to mute their mic', { name }))
  else expectControl(roomId, key, action)
}

export function myHand() {
  return calls.peopleIn(state.roomId).some((person) => person.me && person.handAt !== null)
}

export function setHand(up: boolean) {
  if (!state.roomId) return
  bus.send({ type: 'hand', roomId: state.roomId, up })
}

const sent: number[] = []
const SEND = 8
const SEND_WINDOW = 2000

export function react(emoji: string) {
  const roomId = state.roomId
  if (!roomId || !isReaction(emoji)) return false
  const now = performance.now()
  while (sent.length && now - sent[0] >= SEND_WINDOW) sent.shift()
  if (sent.length >= SEND) return false
  sent.push(now)
  bus.send({ type: 'react', roomId, emoji })
  const me = getMe()
  float(me?.key ?? null, emoji, t('You'))
  return true
}

export function float(key: string | null, emoji: string, name: string) {
  if (!isReaction(emoji) || state.floats.length >= FLOATING) return
  const item = { id: floatId++, key, emoji, name, at: Date.now() }
  state.floats = [...state.floats, item]
  signal.changed()
  setTimeout(() => {
    state.floats = state.floats.filter((other) => other.id !== item.id)
    signal.changed()
  }, FLOAT_FOR + 100)
}

export function callMoment() {
  const roomId = state.roomId
  return Math.max(0, Date.now() - (calls.beganOf(roomId) ?? callStart()))
}

export function callStart() {
  let start = state.joinedAt || Date.now()
  for (const person of calls.peopleIn(state.roomId)) start = Math.min(start, person.at)
  return start
}

let markRef = 0
export function mark(kind: 'decision' | 'task', text: string, momentMs: number): Promise<void> {
  const roomId = state.roomId
  if (!roomId) return Promise.reject(new Error('Not in a call'))
  const request = 'mark-' + ++markRef
  const answer = kind === 'decision' ? 'decision-marked' : 'task-marked'
  const done = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      off()
      reject(new Error('Something went wrong. Try again.'))
    }, 30000)
    const off = bus.on((message) => {
      if (message.type === answer && message.request === request) {
        clearTimeout(timer)
        off()
        resolve()
      } else if (message.type === 'error' && message.request === 'mark-' + kind) {
        clearTimeout(timer)
        off()
        reject(new Error(String(message.message || '')))
      }
    })
  })
  if (kind === 'decision') bus.send({ type: 'mark-decision', roomId, text, momentMs, request })
  else bus.send({ type: 'mark-task', roomId, title: text, momentMs, request })
  return done
}

export function captionOthers() {
  const roomId = state.roomId
  if (!roomId) return
  const began = calls.beganOf(roomId) ?? callStart()
  const now = Date.now()
  for (const segment of state.live.segments) {
    const markKey = segment.key + ':' + segment.startMs
    if (captioned.has(markKey) || !segment.text) continue
    captioned.add(markKey)
    if (now - (began + segment.endMs) > CAPTION_FRESH) continue
    showCaption({ key: segment.key, id: segment.startMs, text: String(segment.text), at: now })
  }
}

function showCaption(line: Caption) {
  state.captions.set(line.key, line)
  signal.changed()
  setTimeout(() => {
    if (state.captions.get(line.key) === line) {
      state.captions.delete(line.key)
      signal.changed()
    }
  }, SHOW_CAPTION)
}

export function captionsOn() {
  return settings.get('captions') === true
}

export function setCaptions(on: boolean) {
  settings.set('captions', on)
  signal.changed()
}

export function openPanel(tab?: PanelTab) {
  if (tab) state.panelTab = tab
  state.panelOpen = true
  signal.changed()
}

export function closePanel() {
  state.panelOpen = false
  signal.changed()
}

export function setPin(id: string | null) {
  state.pinned = state.pinned === id ? null : id
  signal.changed()
}

export function showOnStage(key: string) {
  state.pinned = key
  signal.changed()
}

export function syncOthers(list: calls.InCall[]) {
  const keys = new Set(list.filter((person) => !person.me).map((person) => person.key))
  chimeFor(keys)
  noticeFor(calls.peopleIn(state.roomId), calls.callNoteIn(state.roomId))
  if (!aloneIn(keys.size, calls.mineIn(state.roomId).length) && state.waiting) {
    state.waiting = false
    endRingback()
  }
}

function tick() {
  agenda.tick()
  round.tick()
  tickSignal.changed()
}

let guarded = false
export function guard(on: boolean) {
  if (on === guarded) return
  guarded = on
  if (on) {
    ScreenCapture.preventScreenCaptureAsync('secure-call').catch(() => {})
    if (Platform.OS === 'ios') ScreenCapture.enableAppSwitcherProtectionAsync(0.9).catch(() => {})
  } else {
    ScreenCapture.allowScreenCaptureAsync('secure-call').catch(() => {})
    if (Platform.OS === 'ios') ScreenCapture.disableAppSwitcherProtectionAsync().catch(() => {})
  }
}
