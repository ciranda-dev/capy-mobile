// The call you're in, and the lobby before it (desktop renderer/js/views/call.js without its DOM):
// joining tells the room (presence), where everyone else gets a ring; while nobody has joined you
// hear the ringback; the others' voices and pictures come through the media area (../media.ts); the
// worker's numbers (insights), the transcript as everyone's segments replicate, captions of fresh
// lines, reactions floating from the tiles, raised hands, the owner's controls obeyed, and leaving.
// One call at a time. The screens read it with useSession(); every change bumps its revision.
import { Platform } from 'react-native'
import { StackActions } from '@react-navigation/native'
import * as ScreenCapture from 'expo-screen-capture'
import * as bus from '../../../worker/bus'
import { navigate, navigationRef } from '../../../navigation'
import { getMe } from '../../../store/me'
import { onLeaving } from '../../../store/leaving'
import { getRoom } from '../../../store/rooms'
import * as settings from '../../../store/settings'
import { get as pref } from '../../settings/prefs'
import { t } from '../../../i18n'
import { createSignal } from './store'
import * as perf from '../../../lib/perf'
import * as calls from './calls'
import * as ring from './ring'
import { toast } from './toast'
import { media, type Call, type CameraState, type Facing, type Preview, type Route } from '../media'
import {
  getStatus as getEffectStatus,
  setPick as setEffectPick,
  type BackgroundPick
} from '../../../media/background'
import { asr } from '../ai'
import { fromTest, SHAPE, type Reading } from '../lib/connection'
import { isReaction } from '../lib/reactions'
import { listOf, isObject } from '../lib/safe'
import { aloneIn } from '../lib/devices'
import { startNotesDoc, stopNotesDoc } from './sharedNotes'
import * as agenda from './agenda'
import * as polls from './polls'
import * as round from './round'
import * as deck from './deck'
import * as canvas from './canvas'
import { setSharing } from '../../../store/sharing'

export const signal = createSignal('session')
export const useSession = () => signal.use()
// The worker's numbers for your call (state.insights), for what shows them
export const insightsSignal = createSignal('insights')

const RINGBACK_FOR = 45000 // ms your call rings before it says nobody picked up
const CAPTION_FRESH = 20000 // ms: a line older than this when it lands is no caption
const NET_EVERY = 10000 // ms between the network's tests while you're alone in the call
const SHOW_CAPTION = 8000 // ms a caption stays after its sentence
const FLOAT_FOR = 2600 // ms a reaction floats
const FLOATING = 24 // at most this many float at once
export const START_ALONE = 'Start the call when someone else is here'

export type Meeting = { meetingId: string; occurrence: string; title?: string } | null
export type Segment = { key: string; startMs: number; endMs: number; text: string; lang?: string }
export type Mark = {
  kind: 'decision' | 'task'
  id: string
  momentMs: number
  text: string
  by: string
}
export type Float = { id: number; key: string | null; emoji: string; name: string; at: number }
export type Caption = { key: string; id: number; text: string; at: number }
export type PanelTab =
  'agenda' | 'notes' | 'transcript' | 'messages' | 'polls' | 'insights' | 'captions'

type Lobby = { roomId: string; camera: boolean; meeting: Meeting }

export const state = {
  lobby: null as Lobby | null,
  roomId: null as string | null, // the call you're in
  meeting: null as Meeting,
  joinedAt: 0,
  waiting: false, // nobody else has joined since you did
  rangOut: false, // …and the ringback gave up
  insights: null as any, // the worker's latest numbers for your call
  live: { callId: null as string | null, segments: [] as Segment[], marks: [] as Mark[] },
  panelOpen: false,
  panelTab: 'transcript' as PanelTab,
  shown: false, // the call's screen is the one up (not C7)
  talking: false, // your voice detector says you talk
  levels: new Map<string, number>(), // identity key or 'me' -> 0..1
  floats: [] as Float[],
  captions: new Map<string, Caption>(), // identity key -> the line on screen
  netReading: null as Reading | null, // alone in the call: the network's test
  messagesSeen: '' as string, // the newest message id when the Messages tab was last open
  pinned: null as string | null // a tile someone tapped to hold on the stage
}

const present = new Set<string>() // the others in your call, for the join and leave chimes
const captioned = new Set<string>()
const leftAt = new Map<string, { callId: string; moment: number }>()
let stopRingback: (() => void) | null = null
let ringbackTimer: ReturnType<typeof setTimeout> | null = null
let ticker: ReturnType<typeof setInterval> | null = null
let netTimer: ReturnType<typeof setInterval> | null = null
let floatId = 1
let offMedia: (() => void)[] = []
let askedNotes: string | null = null

// ---- What the worker says

let wired = false
export function init() {
  if (wired) return
  wired = true
  calls.init()
  ring.init()
  agenda.init()
  polls.init()
  round.init()
  deck.init()
  // A log out under way (store/leaving.ts, item 13): the call is left at once, as on a quit
  onLeaving(() => {
    closeLobby()
    if (state.roomId) leave({ quiet: true, toChat: false })
  })
  calls.onCall((roomId, list, before, changed) => {
    if (state.lobby?.roomId === roomId && changed) signal.changed()
    if (roomId !== state.roomId) return
    const callId = calls.callIdOf(roomId)
    if (callId) {
      startNotesDoc(roomId, callId)
      // the transcript so far, once the call's id is known
      if (askedNotes !== callId) {
        askedNotes = callId
        bus.send({ type: 'get-notes', roomId, callId })
      }
    }
    // A hand went up (8.2): everyone in the call hears it, whoever raised it too
    const raised = (person: calls.InCall) => person.handAt !== null
    const newHand = list.some(
      (person) =>
        raised(person) && !raised(before.find((old) => old.key === person.key) || ({} as any))
    )
    if (before.length > 0 && newHand) media.tones.handUp()
    controlsDone(roomId, list)
    syncOthers(list)
    // the screen is drawn again only when what it shows changed (calls.ts lookOf)
    if (changed) signal.changed()
  })
  bus.on((message) => {
    switch (message.type) {
      case 'call-ended':
        if (message.roomId !== state.roomId) return
        leave({ tell: false, toChat: true })
        toast(
          t('{name} ended the call for everyone', {
            name: calls.nameOf(message.roomId, message.by)
          })
        )
        return
      case 'call-control':
        return controlled(message)
      case 'call-full':
        if (message.roomId !== state.roomId) return
        leave({ tell: false, toChat: true })
        toast(t('The call filled up just before you. You can join when someone leaves'))
        return
      case 'reaction':
        if (message.roomId !== state.roomId) return
        float(message.from, message.emoji, calls.nameOf(message.roomId, message.from))
        return
      case 'insights':
        // the Insights tab's own: the worker sends them every second or two
        if (message.roomId !== state.roomId) return
        state.insights = message.insights
        insightsSignal.changed()
        return
      case 'calls': {
        // The transcript of your call, as everyone's segments replicate
        if (message.roomId !== state.roomId) return
        const callId = calls.callIdOf(state.roomId)
        const call = listOf(message.calls).find((item: any) => item?.id === callId)
        if (call && call.segments !== state.live.segments.length) {
          bus.send({ type: 'get-notes', roomId: state.roomId, callId })
        }
        return
      }
      case 'notes': {
        if (message.roomId !== state.roomId || message.callId !== calls.callIdOf(state.roomId)) {
          return
        }
        state.live = {
          callId: message.callId,
          segments: listOf<Segment>(message.segments).filter(isObject),
          marks: listOf<Mark>(message.marks).filter(isObject)
        }
        captionOthers()
        signal.changed()
        return
      }
      case 'room-erased':
      case 'room-left':
        if (state.lobby?.roomId === message.roomId) closeLobby()
        if (message.roomId === state.roomId) leave({ quiet: true, tell: false, toChat: false })
        return
      case 'error':
        // A secure room's start refused with nobody else there (6.3)
        if (message.request === 'join-call' && message.message === START_ALONE) {
          if (message.roomId !== state.roomId) return
          leave({ quiet: true, tell: false, toChat: true })
          toast(t('Start the call when someone else is here'))
        } else if (message.request === 'mark-decision' || message.request === 'mark-task') {
          toast(t('Couldn’t mark the moment. Try again.'))
        }
        return
      case 'identity':
        if (message.state === 'ready') return
        closeLobby()
        if (state.roomId) leave({ quiet: true, tell: false, toChat: false })
        ring.reset()
        return
      case 'suspended':
        // the worklet sleeps: a call it was in has gone quiet (the media area keeps a call alive)
        return
    }
  })
  settings.subscribe(() => {
    const keep = pref('keepCallInBackground') !== false
    if (call && keep !== keptAlive) {
      keptAlive = keep
      // a share keeps the call on in the background while it lasts (it is for other apps)
      if (mediaState.sharing !== 'on') call.setKeepAlive(keep)
    }
    // 0.0.11: Handset mode turned off during the call: the sound goes back to the pick now, and
    // the sensor stops (on: it starts, with the camera off)
    const handset = pref('handsetMode') !== false
    if (call && handset !== handsetOn) {
      handsetOn = handset
      call.setHandsetMode(handset)
    }
  })
  media.onScreen((now, why) => shared(now === 'on', why))
}
let keptAlive = true
let handsetOn = true

// The room's owner muted you, lowered your hand or took you out of the call. The worker obeyed
// only them, and has already lowered the hand or left
function controlled({ roomId, by, action }: any) {
  if (roomId !== state.roomId) return
  const name = calls.nameOf(roomId, by)
  if (action === 'mute') {
    if (call && !call.muted()) call.setMuted(true)
    toast(t('{name} muted you. Unmute when you want to talk', { name }))
  }
  if (action === 'lower') toast(t('{name} lowered your hand', { name }))
  if (action === 'remove') {
    leave({ tell: false, toChat: true })
    // capy-worker rc.4 lets you join again (the desktop's newer sentence is for a worker that
    // holds the removal for the rest of that call)
    toast(t('{name} took you out of the call. You can join again', { name }))
  }
  signal.changed()
}

// ---- Before joining: the lobby

export function secureOf(roomId: string | null | undefined) {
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

// The room's call buttons (camera: with the camera), the ring's Join, a meeting's Join: the
// lobby first. The call you're in (if any) goes on behind it until you join this one
export function openCall(
  roomId: string,
  { camera = false, meeting = null }: { camera?: boolean; meeting?: Meeting } = {}
) {
  if (state.roomId === roomId) return showCall()
  perf.begin('call')
  // A secure room's call isn't started alone (6.3); joining one that runs is always allowed
  if (secureOf(roomId) && calls.othersIn(roomId).length === 0 && !someoneElseOnline(roomId)) {
    toast(t('Start the call when someone else is here'))
    return
  }
  // 1.0.10: a full call has no seat for you, whichever way you came to it
  const full = calls.fullOf(roomId)
  if (full) return toast(t('This call is full · {count} of {limit}', full))
  state.lobby = { roomId, camera, meeting }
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

// Cancel: back where you were (the call you're in, or the room)
export function cancelLobby() {
  closeLobby()
  if (navigationRef.isReady() && navigationRef.canGoBack()) navigationRef.goBack()
}

// Join with what the lobby opened: its preview (mic and camera) is handed over, so nothing
// opens twice. Returns false when the call can't take you
export function joinFromLobby(opts: JoinOptions) {
  const lobby = state.lobby
  if (!lobby) return false
  perf.mark('join pressed')
  const full = calls.fullOf(lobby.roomId) // it filled up while you were in the lobby (1.0.10)
  if (full) {
    toast(t('This call is full · {count} of {limit}', full))
    return false
  }
  if (lobbyAlone(lobby.roomId)) return false
  state.lobby = null
  perf.sync('open the call', () => open(lobby.roomId, opts, lobby.meeting))
  if (navigationRef.isReady()) {
    navigationRef.dispatch(StackActions.replace('call.Call', { roomId: lobby.roomId }))
  }
  perf.mark('call screen asked for')
  return true
}

export type JoinOptions = {
  muted: boolean
  camera: boolean
  facing: Facing
  preview: Preview | null
}

// ---- In the call

function open(roomId: string, { muted, camera, facing, preview }: JoinOptions, meeting: Meeting) {
  if (state.roomId === roomId) return
  if (state.roomId) leave({ quiet: true })
  state.roomId = roomId
  state.meeting = meeting
  state.joinedAt = Date.now()
  state.insights = null
  state.live = { callId: null, segments: [], marks: [] }
  state.captions.clear()
  state.floats = []
  state.levels.clear()
  state.pinned = null
  state.panelOpen = false
  state.panelTab = meeting ? 'agenda' : secureOf(roomId) ? 'insights' : 'transcript'
  // 15.16: a call your other device is in rings nobody again: you're not alone in it
  state.waiting = aloneIn(calls.othersIn(roomId).length, calls.mineIn(roomId).length)
  state.rangOut = false
  state.talking = false
  present.clear()
  captioned.clear()
  for (const person of calls.othersIn(roomId)) present.add(person.key)
  ring.setInCall(roomId)
  deck.follow(roomId)
  if (secureOf(roomId)) guard(true)
  bus.send(
    meeting
      ? {
          type: 'join-call',
          roomId,
          meeting: { meetingId: meeting.meetingId, occurrence: meeting.occurrence }
        }
      : { type: 'join-call', roomId }
  )
  // 11.11 has no AI here, but the transcript so far is read at once
  const callId = calls.callIdOf(roomId)
  if (callId) {
    startNotesDoc(roomId, callId)
    bus.send({ type: 'get-notes', roomId, callId })
  }
  if (state.waiting) startRingback()
  ticker = setInterval(tick, 1000)
  startConnections()
  // Whisper ready before the first thing you say (loaded only when it is on this phone)
  if (asr.transcribing() && !secureOf(roomId)) asr.prepare()
  startMedia(roomId, { muted, camera, facing, preview })
  signal.changed()
}

// The phone's media for the call (src/media): sent 'join-call' first, as desktop call.js does.
// Media sends the voice, the camera, 'camera' and 'speaking' itself; the call shows what comes back
let call: Call | null = null
let transcript: { stop(): Promise<void> } | null = null
let mutedWarned = false
export const mediaState = {
  ready: false, // the call's media is running
  failed: false, // it couldn't start (no media in this build, or no microphone)
  muted: true,
  camera: false,
  // 0.0.4 item 7: your camera on but giving no frames: 'restarting' while it starts again by
  // itself, 'stalled' once that didn't help (your tile says so); null while it gives them
  picture: null as CameraState,
  facing: 'front' as Facing,
  // the route the person picked (or the system chose): the Sound sheet's check. 0.0.11: while the
  // phone is at the ear (handset) the sound is on the earpiece and this stays the pick
  route: 'speaker' as Route,
  routes: [] as Route[],
  handset: false,
  // the route the sound went back to as the phone came away from the ear: the call's line says
  // "Back on speaker" for BACK_FOR ms (backAt: when, so it is announced once)
  back: null as Route | null,
  backAt: 0,
  videos: new Map<string, { camera: boolean; screen: boolean }>(), // whose pictures are coming
  // 0.0.4 item 6: your screen. 'pending' only guards Share while the phone's own sheet may be up
  // (iOS says nothing if it's dismissed); 'on' only once the phone says the capture runs
  sharing: 'off' as 'off' | 'pending' | 'on',
  // 1.0.20: the background effect stopped and media turned your camera off for the others (fail
  // closed): your tile says so until the camera is on again, which it then is without the effect
  effectStopped: false
}
// The person picked an effect again since the stop (the call's Background sheet): the camera comes
// back with that pick, measured again (spec §5), not with Off
let effectPickedAgain = false

function startMedia(roomId: string, { muted, camera, facing, preview }: JoinOptions) {
  mediaState.ready = false
  mediaState.failed = false
  mediaState.muted = muted
  mediaState.camera = camera
  mediaState.picture = null
  mediaState.effectStopped = false
  effectPickedAgain = false
  mediaState.facing = facing
  mediaState.videos = new Map()
  clearBack()
  if (!media.available()) {
    preview?.close()
    mediaState.failed = true
    return
  }
  keptAlive = pref('keepCallInBackground') !== false
  handsetOn = pref('handsetMode') !== false
  const room = getRoom(roomId)
  media
    .startCall(roomId, {
      camera,
      muted,
      facing,
      preview,
      notification: {
        title: 'Capy',
        // a secure room's names nobody and no room; with the privacy screen on, nor does any
        // other (the desktop's ring notification, 10.15)
        text: secureOf(roomId)
          ? t('A call in a secure room')
          : pref('privacyScreen')
            ? t('In a call')
            : t('In a call in {room}', { room: room?.name || t('A room') })
      },
      keepAlive: keptAlive,
      handset: handsetOn
    })
    .then((started) => {
      if (state.roomId !== roomId) return started.stop() // left while it started
      call = started
      mediaState.ready = true
      perf.mark('call media ready')
      readMedia()
      // Your voice into the call's transcript (4.2): words when "Transcribe my voice" is on and
      // Whisper Base is here, else when you spoke only, for the insights. Never in a secure room
      if (!secureOf(roomId)) {
        transcript = asr.start({
          roomId,
          callId: () => calls.callIdOf(roomId),
          clock: () => Date.now() - (calls.beganOf(roomId) ?? callStart()),
          call: started,
          onSegment: (segment) => {
            // your own captions come straight from here, not back from the room
            const me = getMe()
            if (!me || !segment.text) return
            captioned.add(me.key + ':' + segment.startMs)
            showCaption({ key: me.key, id: segment.startMs, text: segment.text, at: Date.now() })
          }
        })
      }
      offMedia = [
        started.onRoute(() => {
          readMedia()
          signal.changed()
        }),
        // 0.0.11: the phone at the ear and away (handset mode). Nothing goes to the room: a route
        // isn't presence. Coming away, the line says where the sound went back to, for 2 s
        started.onHandset((back) => {
          readMedia()
          if (back) showBack(back)
          signal.changed()
        }),
        started.onLevel((key, level) => {
          state.levels.set(key, level)
          levelSignal.changed()
        }),
        started.onTalking((talking, isMuted) => {
          const audible = talking && !isMuted
          if (talking && isMuted && !mutedWarned) {
            mutedWarned = true
            toast(t("You're muted. Unmute to be heard."))
          }
          if (audible === state.talking) return
          state.talking = audible
          signal.changed()
        }),
        started.onVideo((key, track, size) => {
          const now = mediaState.videos.get(key) || { camera: false, screen: false }
          mediaState.videos.set(key, { ...now, [track]: !!size })
          signal.changed()
        }),
        started.onCameraState((picture) => {
          mediaState.picture = picture
          signal.changed()
        }),
        started.onProblem((what) => {
          if (what === 'mic-gone') {
            toast(t('Your microphone went away. Plug it back in, or pick another one.'))
          } else if (what === 'voice-broken') {
            toast(t('Your voice stopped going out. Turn the microphone on again.'))
          } else if (what === 'camera-broken' && !mediaState.picture) {
            // (your tile says it while the camera is being watched, 0.0.4 item 7)
            toast(t('Your camera stopped sending. Turn it on again.'))
          } else if (what === 'effect-stopped') {
            // 1.0.20: media already turned the camera off for the others; nothing went out raw
            mediaState.effectStopped = true
            effectPickedAgain = false
            toast(t('Your camera went off: the background effect couldn’t keep up.'))
          }
          readMedia()
          signal.changed()
        })
      ]
      signal.changed()
    })
    .catch((err) => {
      console.warn('call media:', err?.message)
      if (state.roomId !== roomId) return
      mediaState.failed = true
      toast(t("Couldn't open the microphone."))
      signal.changed()
    })
}

function readMedia() {
  if (!call) return
  mediaState.muted = call.muted()
  mediaState.camera = call.camera()
  mediaState.picture = call.camera() ? call.cameraNow() : null
  mediaState.facing = call.facing()
  // the Sound sheet checks the person's pick, never the sensor's
  mediaState.route = call.pickedRoute()
  mediaState.routes = call.routes()
  mediaState.handset = call.handset()
}

// "Back on speaker" where the call's line is, for BACK_FOR ms (handset-mode.md §2c)
const BACK_FOR = 2000
let backTimer: ReturnType<typeof setTimeout> | null = null

function showBack(route: Route) {
  if (backTimer) clearTimeout(backTimer)
  mediaState.back = route
  mediaState.backAt = Date.now()
  backTimer = setTimeout(() => {
    backTimer = null
    mediaState.back = null
    signal.changed()
  }, BACK_FOR)
}

function clearBack() {
  if (backTimer) clearTimeout(backTimer)
  backTimer = null
  mediaState.back = null
  mediaState.handset = false
}

// The bar's Mic: mute and unmute (the detector still hears you while muted, 10.3)
export function toggleMute() {
  if (!call) {
    toast(t("Couldn't open the microphone."))
    return
  }
  call.setMuted(!call.muted())
  mutedWarned = false
  readMedia()
  signal.changed()
}

export async function toggleCamera() {
  if (!call) {
    toast(t("Couldn't open the camera."))
    return
  }
  const want = !call.camera()
  // 1.0.20: after the effect stopped, the camera comes back without it (the tile said so), unless
  // the person picked an effect again since; Off is set before the camera opens, so its first
  // frame is the one the pick allows
  if (
    want &&
    (mediaState.effectStopped || getEffectStatus().state === 'stopped') &&
    !effectPickedAgain
  ) {
    setEffectPick({ mode: 'off' })
  }
  const on = await call.setCamera(want)
  if (want && !on) toast(t("Couldn't open the camera."))
  if (want && on) {
    mediaState.effectStopped = false
    effectPickedAgain = false
  }
  readMedia()
  signal.changed()
}

// The call's Background sheet: a pick of an effect after a stop is the person's choice again
export function effectPicked(pick: BackgroundPick) {
  if (pick.mode === 'off' || !mediaState.effectStopped) return
  mediaState.effectStopped = false
  effectPickedAgain = true
  signal.changed()
}

export async function flipCamera() {
  if (!call) return
  await call.flip()
  readMedia()
  signal.changed()
}

export async function setRoute(route: Route) {
  if (!call) return
  await call.setRoute(route)
  readMedia()
  signal.changed()
}

// ---- Your screen (0.0.4 item 6; the desktop's toggleScreen, startScreen, stopScreen)

const PENDING_MS = 20000 // iOS: how long Share waits for a broadcast the sheet may have started
let pendingTimer: ReturnType<typeof setTimeout> | null = null

// What More offers: 'yes', 'no' (shown off: "Not available on this phone") or 'none' (not shown)
export function shareSupport(): 'yes' | 'no' | 'none' {
  if (!state.roomId || secureOf(state.roomId)) return 'none' // a secure room shares no screen
  return media.screenSupport()
}

// Capy's sheet said Continue: the phone's own asks next (iOS's broadcast sheet, Android's consent)
export async function startShare() {
  const roomId = state.roomId
  if (!roomId || secureOf(roomId) || mediaState.sharing !== 'off') return
  mediaState.sharing = 'pending'
  signal.changed()
  try {
    const answer = await media.startScreen(roomId, {
      secure: false,
      words: {
        // the shade is on the shared screen too: no room is named (as the privacy screen does)
        notification: t('Sharing your screen · In a call'),
        stop: t('Stop sharing'),
        ended: t('Your screen is no longer shared.')
      }
    })
    if (answer === 'denied') {
      // the person said no: nothing to say (the desktop's NotAllowedError)
      if (mediaState.sharing === 'pending') mediaState.sharing = 'off'
    } else if (answer === 'asked' && mediaState.sharing === 'pending') {
      if (pendingTimer) clearTimeout(pendingTimer)
      pendingTimer = setTimeout(() => {
        pendingTimer = null
        if (mediaState.sharing !== 'pending') return
        mediaState.sharing = 'off'
        signal.changed()
      }, PENDING_MS)
    }
  } catch (err) {
    console.warn('screen share:', (err as Error)?.message)
    if (mediaState.sharing === 'pending') mediaState.sharing = 'off'
    toast(t('Couldn’t share your screen. Try again.'))
  }
  signal.changed()
}

// Stop: the chip, the banner, More (Android's notification stops it natively)
export function stopShare() {
  if (mediaState.sharing === 'off') return
  media.stopScreen('user')
  shared(false, 'user')
}

// A secure room's chat comes up while you share: the phone can't promise iOS keeps it out of the
// broadcast, so the share stops first (ChatScreen)
export function stopShareForSecure() {
  if (mediaState.sharing !== 'on') {
    if (mediaState.sharing === 'pending') stopShare()
    return
  }
  stopShare()
  toast(t('Your screen share stopped: a secure room is open.'))
}

function shared(on: boolean, why: string | null) {
  if (pendingTimer) clearTimeout(pendingTimer)
  pendingTimer = null
  if (on) {
    if (!state.roomId) {
      media.stopScreen('left')
      return
    }
    mediaState.sharing = 'on'
    call?.setKeepAlive(true)
  } else {
    const was = mediaState.sharing
    mediaState.sharing = 'off'
    call?.setKeepAlive(keptAlive)
    if (was === 'on' && why === 'system') toast(t('Your screen is no longer shared.'))
    if (was === 'on' && why === 'error') {
      toast(t('Your screen share stopped working. Share it again.'))
    }
  }
  setSharing(mediaState.sharing === 'on')
  signal.changed()
}

// The levels change many times a second: their own signal, so only the rings redraw
export const levelSignal = createSignal('level')

// The call's screen is up (C3) or the room is (C7)
export function setShown(shown: boolean) {
  if (state.shown === shown) return
  state.shown = shown
  signal.changed()
}

export function showCall() {
  if (!state.roomId) return
  navigate('call.Call', { roomId: state.roomId })
}

// Back to the room's messages while the call goes on (C7)
export function minimize() {
  const roomId = state.roomId
  if (!roomId) return
  if (navigationRef.isReady() && navigationRef.canGoBack()) navigationRef.goBack()
  else navigate('chat.Chat', { roomId })
}

// quiet: no hang-up sound; tell: say so to the worker (it left already when the call ended for
// everyone); toChat: back to the room's messages
export function leave(options: { quiet?: boolean; tell?: boolean; toChat?: boolean } = {}) {
  const { quiet = false, tell = true } = options
  const toChat = options.toChat ?? tell
  const roomId = state.roomId
  if (!roomId) return
  perf.end('left the call')
  const callId = calls.callIdOf(roomId)
  if (callId) leftAt.set(roomId, { callId, moment: callMoment() })
  state.roomId = null
  state.meeting = null
  state.panelOpen = false
  state.insights = null
  state.captions.clear()
  state.floats = []
  state.levels.clear()
  state.netReading = null
  state.shown = false
  present.clear()
  mutedWarned = false
  endRingback()
  if (ticker) clearInterval(ticker)
  ticker = null
  stopConnections()
  for (const off of offMedia) off()
  offMedia = []
  if (tell) bus.send({ type: 'leave-call', roomId })
  // what you were saying still makes it to the transcript
  transcript?.stop().catch(() => {})
  transcript = null
  try {
    call?.stop()
  } catch (err) {
    console.warn('media stop', err)
  }
  call = null
  mediaState.ready = false
  mediaState.videos = new Map()
  mediaState.effectStopped = false
  clearBack()
  effectPickedAgain = false
  // your screen goes with the call (its 'off' says nothing more: leaving is the event)
  if (mediaState.sharing !== 'off') {
    media.stopScreen('left')
    shared(false, 'left')
  }
  stopNotesDoc()
  round.drop(roomId)
  polls.drop(roomId)
  deck.follow(null)
  canvas.stop()
  ring.setInCall(null)
  guard(false)
  if (!quiet) media.tones.chime('leave')
  signal.changed()
  // Off the call's screen: back to the room's messages
  if (navigationRef.isReady()) {
    const route = navigationRef.getCurrentRoute()
    if (route?.name === 'call.Call') {
      if (toChat) navigationRef.dispatch(StackActions.replace('chat.Chat', { roomId }))
      else if (navigationRef.canGoBack()) navigationRef.goBack()
    }
  }
}

// The owner or an admin ends the call for everyone (13.16: a secure room ends erased)
export function endForEveryone() {
  const roomId = state.roomId
  if (!roomId) return
  bus.send({ type: 'end-call', roomId })
  leave({ tell: false, toChat: true })
}

// Whether you run this call: the room's owner, or an admin (9.9)
export function amOwner(roomId = state.roomId) {
  const room = roomId ? getRoom(roomId) : null
  if (!room) return false
  for (const person of room.members.values()) {
    if (person.me && (person.role === 'owner' || person.role === 'admin')) return true
  }
  return false
}

// Whether you may mute, lower the hand of or remove this person (the worker's `runs`)
export function runsFor(key: string, roomId = state.roomId) {
  const member = roomId ? getRoom(roomId)?.members.get(key) : null
  return !!member?.runs
}

// Only the target's own Capy obeys (8.2), so a lowered hand or a removal is said once their call
// state shows it, and a mute (which their state doesn't carry) as what was asked (P36)
const asked = new Map<
  string,
  { roomId: string; key: string; action: 'lower' | 'remove'; at: number }
>()
const ASK_FOR = 30 * 1000

export function control(key: string, action: 'mute' | 'lower' | 'remove') {
  const roomId = state.roomId
  if (!roomId) return
  bus.send({ type: 'call-control', roomId, key, action })
  const name = calls.nameOf(roomId, key)
  if (action === 'mute') toast(t('Asked {name}’s Capy to mute their mic', { name }))
  else asked.set(key + ':' + action, { roomId, key, action, at: Date.now() })
}

function controlsDone(roomId: string, list: calls.InCall[]) {
  for (const [id, ask] of asked) {
    if (ask.roomId !== roomId || Date.now() - ask.at > ASK_FOR) {
      asked.delete(id)
      continue
    }
    const person = list.find((one) => one.key === ask.key)
    const name = calls.nameOf(roomId, ask.key)
    if (ask.action === 'lower' && (!person || person.handAt === null)) {
      asked.delete(id)
      toast(t('Lowered {name}’s hand', { name }))
    } else if (ask.action === 'remove' && !person) {
      asked.delete(id)
      toast(t('{name} is out of the call. They can join again', { name }))
    }
  }
}

export function myHand() {
  return calls.peopleIn(state.roomId).some((person) => person.me && person.handAt !== null)
}

export function setHand(up: boolean) {
  if (!state.roomId) return
  bus.send({ type: 'hand', roomId: state.roomId, up })
}

// ---- Reactions (8.2): over presence, not kept; at most SEND in SEND_WINDOW from you

const sent: number[] = []
const SEND = 8
const SEND_WINDOW = 2000

export function react(emoji: string) {
  const roomId = state.roomId
  if (!roomId || !isReaction(emoji)) return false
  const now = Date.now()
  while (sent.length && now - sent[0] >= SEND_WINDOW) sent.shift()
  if (sent.length >= SEND) return false
  sent.push(now)
  bus.send({ type: 'react', roomId, emoji })
  const me = getMe()
  float(me?.key ?? null, emoji, t('You'))
  return true
}

function float(key: string | null, emoji: string, name: string) {
  if (!isReaction(emoji) || state.floats.length >= FLOATING) return
  const item = { id: floatId++, key, emoji, name, at: Date.now() }
  state.floats = [...state.floats, item]
  signal.changed()
  setTimeout(() => {
    state.floats = state.floats.filter((other) => other.id !== item.id)
    signal.changed()
  }, FLOAT_FOR + 100)
}

// ---- Decision and Task (11.8): the moment on the call's own clock

// ms into the call on its own clock
export function callMoment() {
  const roomId = state.roomId
  return Math.max(0, Date.now() - (calls.beganOf(roomId) ?? callStart()))
}

// When the call started: whoever has been in it longest
export function callStart() {
  let start = state.joinedAt || Date.now()
  for (const person of calls.peopleIn(state.roomId)) start = Math.min(start, person.at)
  return start
}

let markRef = 0
// Resolves once the worker kept it ('decision-marked' / 'task-marked' with the same request), so
// the line that says it was marked says only what happened; rejects with the worker's sentence
export function mark(kind: 'decision' | 'task', text: string, momentMs: number): Promise<void> {
  const roomId = state.roomId
  if (!roomId) return Promise.reject(new Error('Not in a call'))
  const request = 'mark-' + ++markRef
  const answer = kind === 'decision' ? 'decision-marked' : 'task-marked'
  const sent = new Promise<void>((resolve, reject) => {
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
  return sent
}

// ---- Captions (8.3): from the transcript, a line once and only while it's fresh

function captionOthers() {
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

// ---- The panel (C5/C6)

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

// A share's chip puts it on the stage ('screen:<key>', 'deck', 'canvas'); 'grid' folds the share
// back into its chip (Minimize). Nothing is sent: it is what this phone looks at
export function showOnStage(key: string) {
  state.pinned = key
  signal.changed()
}

// ---- Ringback, chimes, the network's test while alone

function startRingback() {
  stopRingback = media.tones.ringback()
  ringbackTimer = setTimeout(() => {
    endRingback()
    state.rangOut = true
    signal.changed()
  }, RINGBACK_FOR)
}

function endRingback() {
  if (ringbackTimer) clearTimeout(ringbackTimer)
  ringbackTimer = null
  stopRingback?.()
  stopRingback = null
}

// Someone joined or left your call: a chime, and the ringback ends with the first one in. 15.16:
// your other device joining ends the wait too, though it is you, not someone new (no chime)
function syncOthers(list: calls.InCall[]) {
  const keys = new Set(list.filter((person) => !person.me).map((person) => person.key))
  for (const key of keys) if (!present.has(key)) media.tones.chime('join')
  for (const key of present) if (!keys.has(key)) media.tones.chime('leave')
  present.clear()
  for (const key of keys) present.add(key)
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

// The clocks on screen (the call's time, the agenda's, the round's): one tick a second
export const tickSignal = createSignal('tick')

let netRef = 0
function askNetwork() {
  const roomId = state.roomId
  if (!roomId) return
  if (calls.othersIn(roomId).length > 0) return
  const ref = 'call-' + ++netRef + '-' + Date.now()
  bus
    .once((message) => message.type === 'connection-test' && message.ref === ref, 30000)
    .then((message) => {
      if (state.roomId !== roomId) return
      state.netReading = fromTest(message)
      signal.changed()
    })
    .catch(() => {})
  // the call's own rates (16v); fresh: false takes the worker's last test while it is recent, so
  // a call alone sends a burst a minute at most (an older worker ignores both)
  bus.send({ type: 'test-connection', roomId, ref, fresh: false, shape: SHAPE })
}

function startConnections() {
  state.netReading = null
  if (netTimer) clearInterval(netTimer)
  netTimer = setInterval(askNetwork, NET_EVERY)
  askNetwork()
}

function stopConnections() {
  if (netTimer) clearInterval(netTimer)
  netTimer = null
}

// When you left a room's call (for "spoke for…" lines and a rejoin)
export function leftAtOf(roomId: string) {
  return leftAt.get(roomId) || null
}

// A secure room's call lets nothing out (6.3): no screenshot or recording while it runs (Android's
// FLAG_SECURE; iOS's own protection), and its card in the app switcher is blurred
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
