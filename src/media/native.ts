import { requireOptionalNativeModule } from 'expo-modules-core'
import * as perf from '../lib/perf'
import { holdEffect } from './background'

export type RouteState = { route: string; routes: string[] }

export type RingDoes = {
  sound: boolean
  vibrate: boolean
  why: 'ring' | 'dnd' | 'silent' | 'vibrate' | 'volume' | 'none'
}

type Subscription = { remove(): void }

export type NativeMedia = {
  startAudio(capture: boolean): Promise<RouteState>
  stopAudio(): void
  takeMic?(): boolean
  setKeepAlive(on: boolean): void
  noiseSupported?(): boolean
  setNoiseSuppression?(on: boolean): void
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
  wantFrames?(on: boolean): void
  setFrameRate?(fps: number): void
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
  startRing?(
    id: string,
    pcm: Uint8Array,
    sound: boolean,
    vibrate: boolean,
    period: number,
    timeoutMs: number
  ): RingDoes
  stopRing?(id: string): void
  screenSupported?(): boolean
  startScreen?(
    longest: number,
    fps: number,
    words: { notification: string; stop: string; ended: string }
  ): Promise<string>
  stopScreen?(): void
  wantScreenFrames?(on: boolean): void
  takeScreenFrame?(): ArrayBuffer
  hasProximity?(): Promise<boolean>
  startProximity?(): Promise<boolean>
  stopProximity?(): void
  setPip?(on: boolean, stream: string | null, name: string, wide: boolean, recording: string): void
  callStart?(roomId: string, name: string, video: boolean, incoming: boolean): void
  callEnd?(): void
  callMuted?(muted: boolean): void
  takeCallAnswer?(): Promise<{ room: string; muted: boolean } | null>
  rungCall?(): Promise<string | null>
  endRing?(roomId: string): void
  setVoip?(on: boolean): void
  voipToken?(): Promise<string>
  multitaskingCamera?(): boolean
  addListener(event: string, fn: (payload: any) => void): Subscription
}

export type CameraStats = {
  running: boolean
  captured: number
  packed: number
  sensorFps: number
  firstFrameMs: number | null
  interrupted: string | null
  error: string | null
  pressure: string | null
  range?: string | null
}

export const native: NativeMedia | null = requireOptionalNativeModule<NativeMedia>('CapyMedia')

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
    if (!buffer || buffer.byteLength < 4 + 960 * 2) return
    const frames = new Uint8Array(buffer)
    for (const user of audioUsers) {
      try {
        user(frames)
      } catch (err) {
        console.error('media: a microphone listener', err)
      }
    }
  })
  // the module tells JavaScript once until drained, so frames left before a reload would keep it silent
  native.drainAudio()
}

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

type FrameUser = (frame: Uint8Array) => void
const frameUsers = new Set<FrameUser>()
const frameRates = new Map<FrameUser, number>()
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
  native.takeVideoFrame()
}

export const CAMERA_SIZE = { width: 360, height: 640, fps: 15 }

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

function rateNow() {
  let most = 0
  for (const fps of frameRates.values()) most = Math.max(most, fps)
  return most > 0 ? most : CAMERA_SIZE.fps
}

export function setCameraRate(user: FrameUser, fps: number): boolean {
  if (!frameUsers.has(user) || !native?.setFrameRate) return false
  frameRates.set(user, fps)
  native.setFrameRate(rateNow())
  return true
}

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

// otherwise Android copies each 345 KB frame onto the JavaScript thread 15 times a second for nobody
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

export function onRoute(fn: (state: RouteState) => void): () => void {
  if (!native) return () => {}
  const subscription = native.addListener('onRoute', (state: RouteState) => fn(state))
  return () => subscription.remove()
}

export function noiseSupported(): boolean {
  try {
    return native?.noiseSupported?.() === true
  } catch {
    return false
  }
}

export function setNoiseSuppression(on: boolean) {
  native?.setNoiseSuppression?.(on)
}

export function multitaskingCamera(): boolean {
  try {
    return native?.multitaskingCamera?.() === true
  } catch {
    return false
  }
}

export function onCameraInterrupted(fn: (reason: string | null) => void): () => void {
  if (!native) return () => {}
  const subscription = native.addListener('onCameraInterrupted', ({ reason }: any) =>
    fn(typeof reason === 'string' ? reason : null)
  )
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
