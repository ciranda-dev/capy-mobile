// The local Expo module (modules/capy-media): microphone, speaker, camera, pictures and players,
// shared by everyone who needs them. The microphone and the camera are opened once for all their
// users (a lobby handing over to a call, a voice message recorded while a call runs) and closed when
// the last one lets go; their frames fan out to whoever listens. Null when this build has no module.
import { requireOptionalNativeModule } from 'expo-modules-core'
import * as perf from '../lib/perf'
import { holdEffect } from './background'

export type RouteState = { route: string; routes: string[] }

// What a ring does on this phone: Android says why it holds back ('dnd': Do Not Disturb,
// 'silent', 'vibrate': the ringer mode, 'volume': the ring volume at 0); iOS can't tell
export type RingDoes = {
  sound: boolean
  vibrate: boolean
  why: 'ring' | 'dnd' | 'silent' | 'vibrate' | 'volume' | 'none'
}

type Subscription = { remove(): void }

export type NativeMedia = {
  startAudio(capture: boolean): Promise<RouteState>
  stopAudio(): void
  setKeepAlive(on: boolean): void
  drainAudio(): ArrayBuffer
  playPcm(key: string, pcm: Uint8Array): void
  forgetPeer(key: string): void
  getRoute(): RouteState
  setRoute(route: string): Promise<void>
  startService(title: string, text: string, camera: boolean): void
  stopService(): void
  startCamera(
    facing: string,
    width: number,
    height: number,
    fps: number
  ): Promise<{ facing: string }>
  stopCamera(): void
  flipCamera(): Promise<string>
  takeVideoFrame(): ArrayBuffer
  // a build before 0.0.2 has none: every frame is packed and told then
  wantFrames?(on: boolean): void
  // 0.0.4: how many frames a second are packed and told at most, changed while the camera runs (a
  // build before it keeps the rate startCamera was given)
  setFrameRate?(fps: number): void
  // 0.0.4: what the camera did, for the call's log: never a picture, only counts and states
  cameraStats?(): CameraStats
  takePhoto(): Promise<{ uri: string; width: number; height: number }>
  pushFrame(key: string, width: number, height: number, data: Uint8Array): void
  clearFrames(key: string): void
  playerLoad(id: string, path: string): Promise<number>
  playerPlay(id: string): void
  playerPause(id: string): void
  playerSeek(id: string, ms: number): void
  playerRate(id: string, rate: number): void
  playerState(id: string): { position: number; duration: number; playing: boolean }
  playerRelease(id: string): void
  playTone(id: string, pcm: Uint8Array, loop: boolean, ring: boolean): void
  stopTone(id: string): void
  // 0.0.3: a call ringing, as far as the phone allows (a build before it has none: playTone then)
  startRing?(
    id: string,
    pcm: Uint8Array,
    sound: boolean,
    vibrate: boolean,
    period: number,
    timeoutMs: number
  ): RingDoes
  stopRing?(id: string): void
  // 0.0.4: your screen in a call (src/media/screen.ts; a build before it has none). startScreen
  // resolves 'on' (Android, once it captures), 'asked' (iOS, its broadcast sheet up) or 'denied'
  screenSupported?(): boolean
  startScreen?(
    longest: number,
    fps: number,
    words: { notification: string; stop: string; ended: string }
  ): Promise<string>
  stopScreen?(): void
  wantScreenFrames?(on: boolean): void
  takeScreenFrame?(): ArrayBuffer
  // 0.0.11: handset mode's proximity sensor (handset.ts; a build before it has none). Its readings
  // come as onProximity { state: 'near' | 'far' | 'away' | 'error' }; startProximity resolves false
  // when there is no sensor or it couldn't be read
  hasProximity?(): Promise<boolean>
  startProximity?(): Promise<boolean>
  stopProximity?(): void
  addListener(event: string, fn: (payload: any) => void): Subscription
}

// What the camera did since it started (0.0.4, the call's log): frames the sensor gave and frames
// packed for JavaScript, the sensor's pace as measured (frames a second over the last ones), how long
// the first frame took (ms, null before one), whether the session runs and why the system
// interrupted it, and the phone's heat as the system says it (iOS: nominal, fair, serious, critical)
export type CameraStats = {
  running: boolean
  captured: number
  packed: number
  sensorFps: number
  firstFrameMs: number | null
  interrupted: string | null
  error: string | null
  pressure: string | null
  range?: string | null // Android: the frame rate range the session runs at ("30-60")
}

export const native: NativeMedia | null = requireOptionalNativeModule<NativeMedia>('CapyMedia')

// ---- the microphone

type AudioUser = (frames: Uint8Array) => void
const audioUsers = new Set<AudioUser>()
let audioHolders = 0
let audioStarting: Promise<RouteState> | null = null
let audioWired = false

function wireAudio() {
  if (audioWired || !native) return
  audioWired = true
  native.addListener('onAudio', () => {
    const buffer = native.drainAudio()
    if (!buffer || buffer.byteLength < 4 + 960 * 2) return // shorter than one frame: none
    const frames = new Uint8Array(buffer)
    for (const user of audioUsers) {
      try {
        user(frames)
      } catch (err) {
        console.error('media: a microphone listener', err)
      }
    }
  })
  // The module tells JavaScript once until it drains: a drain now starts that over (frames an
  // earlier runtime left, after a reload, would otherwise keep it from ever telling this one)
  native.drainAudio()
}

// Opens the microphone and the speaker (once for everyone); release() lets go
export async function holdAudio(user: AudioUser | null): Promise<() => void> {
  if (!native) throw new Error('No media module in this build')
  wireAudio()
  audioHolders++
  if (user) audioUsers.add(user)
  try {
    if (audioHolders === 1 || !audioStarting) audioStarting = native.startAudio(true)
    await perf.span('startAudio', () => audioStarting!)
  } catch (err) {
    release()
    throw err
  }
  let released = false
  function release() {
    if (released) return
    released = true
    if (user) audioUsers.delete(user)
    audioHolders--
    if (audioHolders <= 0) {
      audioHolders = 0
      audioStarting = null
      native?.stopAudio()
    }
  }
  return release
}

// ---- the camera

type FrameUser = (frame: Uint8Array) => void
const frameUsers = new Set<FrameUser>()
const frameRates = new Map<FrameUser, number>() // the frames a second each user takes
let cameraHolders = 0
let cameraFacing: 'front' | 'back' = 'front'
let cameraWired = false
let firstFrame = false

function wireCamera() {
  if (cameraWired || !native) return
  cameraWired = true
  native.addListener('onVideoFrame', () => {
    if (firstFrame) {
      firstFrame = false
      perf.mark('first camera frame')
    }
    const buffer = native.takeVideoFrame()
    if (!buffer || buffer.byteLength < 16) return
    const frame = new Uint8Array(buffer)
    for (const user of frameUsers) {
      try {
        user(frame)
      } catch (err) {
        console.error('media: a camera listener', err)
      }
    }
  })
  native.takeVideoFrame() // as wireAudio's drain
}

// Portrait frames at most 360 x 640: a call's camera on a phone (the desktop sends up to 1280 wide;
// any size decodes on the other side), at most `fps` of them a second unless a user asks for another
// rate. The sensor itself runs at its best (0.0.4: 60 where its format has it, else 30), so your own
// picture moves smoothly whatever is sent: 0.0.3 set the sensor to the 15 a second it sent, and the
// preview with it
export const CAMERA_SIZE = { width: 360, height: 640, fps: 15 }

// effect (1.0.20): this holder is a lobby or a call, whose camera the person's background effect
// applies to (background.ts): the engine has the pick before the camera opens, so the first frame
// it hands over is already processed (or refused). Photos and video messages hold it without
export async function holdCamera(
  user: FrameUser | null,
  facing: 'front' | 'back' = cameraFacing,
  fps: number = CAMERA_SIZE.fps,
  { effect = false }: { effect?: boolean } = {}
): Promise<() => void> {
  if (!native) throw new Error('No media module in this build')
  wireCamera()
  const held = effect ? holdEffect() : null
  if (held) await held.ready
  cameraHolders++
  if (user) {
    frameUsers.add(user)
    frameRates.set(user, fps)
  }
  framesWanted()
  try {
    if (cameraHolders === 1) {
      firstFrame = true
      const started = await perf.span('startCamera', () =>
        native!.startCamera(facing, CAMERA_SIZE.width, CAMERA_SIZE.height, rateNow())
      )
      cameraFacing = started.facing === 'back' ? 'back' : 'front'
    } else {
      native.setFrameRate?.(rateNow())
    }
  } catch (err) {
    release()
    throw err
  }
  let released = false
  function release() {
    if (released) return
    released = true
    if (user) {
      frameUsers.delete(user)
      frameRates.delete(user)
    }
    framesWanted()
    cameraHolders--
    if (cameraHolders <= 0) {
      cameraHolders = 0
      native?.stopCamera()
    } else {
      native?.setFrameRate?.(rateNow())
    }
    held?.release()
  }
  return release
}

// The frames a second the camera hands over: the most any user takes
function rateNow() {
  let most = 0
  for (const fps of frameRates.values()) most = Math.max(most, fps)
  return most > 0 ? most : CAMERA_SIZE.fps
}

// A user takes another number of frames a second (a call's camera in a big call, or that nobody
// takes); whether this build can change it while the camera runs. A build that can't keeps the
// rate the camera started with: before 0.0.4 iOS set its sensor to that rate, so a lower one
// would have slowed your own preview too
export function setCameraRate(user: FrameUser, fps: number): boolean {
  if (!frameUsers.has(user) || !native?.setFrameRate) return false
  frameRates.set(user, fps)
  native.setFrameRate(rateNow())
  return true
}

// The camera started again for everyone holding it (a call whose camera stopped sending, 0.0.4
// item 7): stopped, then started as it was. Its frames go to the same users
export async function restartCamera(): Promise<void> {
  if (!native || cameraHolders === 0) return
  native.stopCamera()
  firstFrame = true
  const started = await native.startCamera(
    cameraFacing,
    CAMERA_SIZE.width,
    CAMERA_SIZE.height,
    rateNow()
  )
  cameraFacing = started.facing === 'back' ? 'back' : 'front'
}

export function cameraStats(): CameraStats | null {
  try {
    return native?.cameraStats?.() ?? null
  } catch {
    return null
  }
}

// The camera packs and tells frames only while someone here takes them: a preview alone (the
// lobby, the composer's camera before it records) shows them natively and needs none. Android
// copied each 345 KB frame onto the JavaScript thread 15 times a second for nobody
function framesWanted() {
  native?.wantFrames?.(frameUsers.size > 0)
}

export function facingNow() {
  return cameraFacing
}

export async function flipCamera(): Promise<'front' | 'back'> {
  if (!native || cameraHolders === 0) return cameraFacing
  const facing = await native.flipCamera()
  cameraFacing = facing === 'back' ? 'back' : 'front'
  return cameraFacing
}

// ---- events

export function onRoute(fn: (state: RouteState) => void): () => void {
  if (!native) return () => {}
  const subscription = native.addListener('onRoute', (state: RouteState) => fn(state))
  return () => subscription.remove()
}

export function onProblem(fn: (what: string) => void): () => void {
  if (!native) return () => {}
  const subscription = native.addListener('onProblem', ({ what }: { what: string }) => fn(what))
  return () => subscription.remove()
}

export function onPlayer(fn: (id: string, state: string) => void): () => void {
  if (!native) return () => {}
  const subscription = native.addListener('onPlayer', ({ id, state }: any) => fn(id, state))
  return () => subscription.remove()
}
