import { Platform } from 'react-native'
import * as settings from '../../../store/settings'
import { getRoom } from '../../../store/rooms'
import { setSharing } from '../../../store/sharing'
import * as bus from '../../../worker/bus'
import { get as pref } from '../../settings/prefs'
import { t } from '../../../i18n'
import * as perf from '../../../lib/perf'
import { media, type Call, type CameraState, type Facing, type Preview, type Route } from '../media'
import {
  getStatus as getEffectStatus,
  setPick as setEffectPick,
  type BackgroundPick
} from '../../../media/background'
import { createSignal } from './store'
import { signal } from './sessionSignal'
import { toast } from './toast'

const BACK_FOR = 2000
const PENDING_MS = 20000
// the last word after letting go of the mic is no reason to say "you're muted"
const LET_GO_QUIET = 2000

export const mediaState = {
  ready: false,
  failed: false,
  muted: true,
  camera: false,
  picture: null as CameraState,
  facing: 'front' as Facing,
  route: 'speaker' as Route,
  routes: [] as Route[],
  handset: false,
  back: null as Route | null,
  backAt: 0,
  talking: false,
  holding: false,
  audioOnly: false,
  videos: new Map<
    string,
    { camera: boolean; screen: { width: number; height: number } | null; wide?: boolean }
  >(),
  sharing: 'off' as 'off' | 'pending' | 'on',
  effectStopped: false
}

export const levels = new Map<string, number>()
export const levelSignal = createSignal('level')

let room: string | null = null
let call: Call | null = null
let offMedia: (() => void)[] = []
let mutedWarned = false
let letGoAt = 0
let effectPickedAgain = false
let keptAlive = true
let handsetOn = true
let denoising = true
let backTimer: ReturnType<typeof setTimeout> | null = null
let pendingTimer: ReturnType<typeof setTimeout> | null = null
let pausedCamera = false
let away = false
let systemMute: boolean | null = null
let micBlocked = false

export function init() {
  settings.subscribe(() => {
    const keep = pref('keepCallInBackground') !== false
    if (call && keep !== keptAlive) {
      keptAlive = keep
      if (mediaState.sharing !== 'on') call.setKeepAlive(keep)
    }
    const handset = pref('handsetMode') !== false
    if (call && handset !== handsetOn) {
      handsetOn = handset
      call.setHandsetMode(handset)
    }
    const denoise = pref('noiseSuppression') !== false
    if (room && denoise !== denoising) {
      denoising = denoise
      media.setNoiseSuppression(denoise)
    }
  })
  media.onScreen((now, why) => shared(now === 'on', why))
}

// Android's native capture never asks for the microphone or the camera, iOS asks as it opens them
function ask(what: string, request: () => Promise<boolean>) {
  if (Platform.OS !== 'android') return Promise.resolve(true)
  return request().catch((err) => {
    console.warn('permission ' + what + ':', err)
    return false
  })
}

export const allowMic = () => ask('microphone', () => media.requestMic())
export const allowCamera = () => ask('camera', () => media.requestCamera())

export async function openLobbyPreview(camera: boolean, facing: Facing) {
  const mic = await allowMic()
  const allowed = camera && (await allowCamera())
  const preview = await media.openPreview({ camera: allowed, facing }).catch((err) => {
    console.warn('lobby preview:', err?.message)
    return null
  })
  return { mic, camera: allowed, preview }
}

export function startMedia(
  roomId: string,
  {
    muted,
    camera,
    facing,
    preview,
    audioOnly = false,
    micBlocked: blocked = false
  }: {
    muted: boolean
    camera: boolean
    facing: Facing
    preview: Preview | null
    audioOnly?: boolean
    micBlocked?: boolean
  },
  onReady: (call: Call) => void
) {
  room = roomId
  micBlocked = blocked
  if (blocked) muted = true
  mediaState.audioOnly = audioOnly
  if (audioOnly) {
    camera = false
    bus.send({ type: 'call-view', roomId, camera: [], screen: [] })
  }
  mediaState.ready = false
  mediaState.failed = false
  mediaState.muted = muted
  mediaState.camera = camera
  mediaState.picture = null
  mediaState.effectStopped = false
  mediaState.talking = false
  mediaState.holding = false
  effectPickedAgain = false
  mediaState.facing = facing
  mediaState.videos = new Map()
  levels.clear()
  clearBack()
  if (!media.available()) {
    preview?.close()
    mediaState.failed = true
    return
  }
  if (blocked) toast(t('Capy can’t use the microphone. Allow it in Settings.'))
  keptAlive = pref('keepCallInBackground') !== false
  handsetOn = pref('handsetMode') !== false
  denoising = pref('noiseSuppression') !== false
  media.setNoiseSuppression(denoising)
  const here = getRoom(roomId)
  media
    .startCall(roomId, {
      camera,
      muted,
      facing,
      preview,
      notification: {
        title: 'Capy',
        text: here?.secure
          ? t('A call in a secure room')
          : pref('privacyScreen')
            ? t('In a call')
            : t('In a call in {room}', { room: here?.name || t('A room') })
      },
      keepAlive: keptAlive,
      handset: handsetOn
    })
    .then((started) => {
      if (room !== roomId) return started.stop()
      call = started
      if (systemMute !== null && started.muted() !== systemMute) started.setMuted(systemMute)
      systemMute = null
      mediaState.ready = true
      perf.mark('call media ready')
      readMedia()
      if (mediaState.audioOnly) cameraOff()
      onReady(started)
      offMedia = [
        started.onRoute(() => {
          readMedia()
          signal.changed()
        }),
        started.onHandset((back) => {
          readMedia()
          if (back) showBack(back)
          signal.changed()
        }),
        started.onLevel((key, level) => {
          levels.set(key, level)
          levelSignal.changed()
        }),
        started.onTalking((talking, isMuted) => {
          const audible = talking && !isMuted
          if (talking && isMuted && !mutedWarned && Date.now() - letGoAt > LET_GO_QUIET) {
            mutedWarned = true
            toast(t("You're muted. Unmute to be heard."))
          }
          if (audible === mediaState.talking) return
          mediaState.talking = audible
          signal.changed()
        }),
        started.onVideo((key, track, size) => {
          const now = mediaState.videos.get(key) || { camera: false, screen: null }
          mediaState.videos.set(
            key,
            track === 'screen'
              ? { ...now, screen: size }
              : { ...now, camera: !!size, wide: !!size && size.width > size.height }
          )
          signal.changed()
        }),
        started.onCameraState((picture) => {
          mediaState.picture = picture
          signal.changed()
        }),
        started.onProblem((what) => {
          if (what === 'mic-gone' && !micBlocked) {
            toast(t('Your microphone went away. Plug it back in, or pick another one.'))
          } else if (what === 'voice-broken') {
            toast(t('Your voice stopped going out. Turn the microphone on again.'))
          } else if (what === 'camera-broken' && !mediaState.picture) {
            toast(t('Your camera stopped sending. Turn it on again.'))
          } else if (what === 'noise-off') {
            toast(t('Noise suppression is off for this call.'))
          } else if (what === 'effect-stopped') {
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
      if (room !== roomId) return
      mediaState.failed = true
      toast(t("Couldn't open the microphone."))
      signal.changed()
    })
}

export function stopMedia() {
  room = null
  systemMute = null
  micBlocked = false
  pausedCamera = false
  media.setNoiseSuppression(false)
  mutedWarned = false
  levels.clear()
  for (const off of offMedia) off()
  offMedia = []
  try {
    call?.stop()
  } catch (err) {
    console.warn('media stop', err)
  }
  call = null
  mediaState.ready = false
  mediaState.holding = false
  mediaState.audioOnly = false
  mediaState.videos = new Map()
  mediaState.effectStopped = false
  clearBack()
  effectPickedAgain = false
  if (mediaState.sharing !== 'off') {
    media.stopScreen('left')
    shared(false, 'left')
  }
}

function readMedia() {
  if (!call) return
  mediaState.muted = call.muted()
  mediaState.camera = call.camera()
  mediaState.picture = call.camera() ? call.cameraNow() : null
  mediaState.facing = call.facing()
  mediaState.route = call.pickedRoute()
  mediaState.routes = call.routes()
  mediaState.handset = call.handset()
  media.reportMuted(mediaState.muted)
}

export function mutedFromCallKit(muted: boolean) {
  if (!call) {
    if (room) systemMute = muted
    return
  }
  if (call.muted() === muted) return
  call.setMuted(muted)
  mutedWarned = false
  mediaState.holding = false
  readMedia()
  signal.changed()
}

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

export function mutedByOwner() {
  if (!call) return
  if (!call.muted()) call.setMuted(true)
  mediaState.holding = false
  readMedia()
}

export function toggleMute() {
  if (!call) {
    toast(t("Couldn't open the microphone."))
    return
  }
  if (micBlocked && call.muted()) return void takeMic(call, true)
  call.setMuted(!call.muted())
  mutedWarned = false
  mediaState.holding = false
  readMedia()
  signal.changed()
}

export function holdToTalk(down: boolean) {
  if (!call) {
    if (down) toast(t("Couldn't open the microphone."))
    return
  }
  if (down === mediaState.holding) return
  if (down && micBlocked) return void takeMic(call, false)
  if (down && !call.muted()) return
  mediaState.holding = down
  if (!down) letGoAt = Date.now()
  call.setMuted(!down)
  readMedia()
  signal.changed()
}

async function takeMic(here: Call, unmute: boolean) {
  if (!(await allowMic())) {
    if (call === here) toast(t('Capy can’t use the microphone. Allow it in Settings.'))
    return
  }
  if (call !== here || !micBlocked) return
  if (!here.takeMic()) {
    toast(t("Couldn't open the microphone."))
    return
  }
  micBlocked = false
  if (unmute && here.muted()) here.setMuted(false)
  readMedia()
  signal.changed()
}

export async function setAudioOnly(on: boolean) {
  if (!room) return
  mediaState.audioOnly = on
  bus.send({ type: 'call-view', roomId: room, camera: on ? [] : null, screen: on ? [] : null })
  signal.changed()
  if (!on) return
  stopShare()
  await cameraOff()
}

// iOS stops the camera in the background, and in picture in picture without multitasking camera
// access: the others see it off, never its last frame
export async function followApp(next: string, ios: boolean) {
  if (!ios) return
  away = next === 'background' && !media.multitaskingCamera()
  if (!call) return
  if (away && call.camera()) {
    pausedCamera = true
    await cameraOff()
  } else if (next === 'active' && pausedCamera && !mediaState.audioOnly) {
    pausedCamera = false
    const on = await call.setCamera(true).catch(() => false)
    if (on && away) return pauseAgain()
    readMedia()
    signal.changed()
  }
}

// a camera that finished opening after Capy went away again is paused too
function pauseAgain() {
  pausedCamera = true
  return cameraOff()
}

async function cameraOff() {
  if (!call?.camera()) return
  await call.setCamera(false).catch(() => toast(t('Couldn’t turn the camera off.')))
  readMedia()
  signal.changed()
}

export async function toggleCamera() {
  if (!call) {
    toast(t("Couldn't open the camera."))
    return
  }
  const here = call
  const want = !call.camera()
  if (want && mediaState.audioOnly) {
    toast(t('Audio only is on: no video goes out or comes in. Turn it off in More to use video.'))
    return
  }
  if (want && !(await allowCamera())) {
    toast(t('Capy can’t use the camera. Allow it in Settings.'))
    return
  }
  if (call !== here) return
  if (
    want &&
    (mediaState.effectStopped || getEffectStatus().state === 'stopped') &&
    !effectPickedAgain
  ) {
    setEffectPick({ mode: 'off' })
  }
  const on = await call.setCamera(want)
  if (want && on && mediaState.audioOnly) return cameraOff()
  if (want && on && away) return pauseAgain()
  if (want && !on) toast(t("Couldn't open the camera."))
  if (want && on) {
    mediaState.effectStopped = false
    effectPickedAgain = false
  }
  readMedia()
  signal.changed()
}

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

export function shareSupport(): 'yes' | 'no' | 'none' {
  if (!room || getRoom(room)?.secure) return 'none'
  return media.screenSupport()
}

export async function startShare() {
  const roomId = room
  if (!roomId || getRoom(roomId)?.secure || mediaState.sharing !== 'off') return
  mediaState.sharing = 'pending'
  signal.changed()
  try {
    const answer = await media.startScreen(roomId, {
      secure: false,
      words: {
        notification: t('Sharing your screen · In a call'),
        stop: t('Stop sharing'),
        ended: t('Your screen is no longer shared.')
      }
    })
    if (answer === 'denied') {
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

export function stopShare() {
  if (mediaState.sharing === 'off') return
  media.stopScreen('user')
  shared(false, 'user')
}

// the phone can't promise iOS keeps a secure room's chat out of the broadcast, so the share stops first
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
    if (!room) {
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
