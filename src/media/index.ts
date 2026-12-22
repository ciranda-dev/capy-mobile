/* global __DEV__ */
import { Camera } from 'expo-camera'
import { native } from './native'
import { hasWorklet } from './worklet'
import { startCall as start } from './call'
import { openPreview as open } from './lobby'
import type { Call, CallOptions, Facing, Permission, Preview } from './types'

export type * from './types'
export { VideoView, SelfView } from './views'
export { tones } from './tones'
export type { RingDoes } from './native'
export { decodeClip } from './chat'
export { noiseSupported, setNoiseSuppression } from './native'
export {
  screenSupported,
  screenSupport,
  startScreen,
  stopScreen,
  screenOn,
  onScreen
} from './screen'
export type { ScreenState, ScreenEnd, ScreenWords } from './screen'
export { setPip, usePip } from './pip'
export {
  reportCall,
  reportMuted,
  reportEnded,
  followCallKit,
  systemRings,
  endSystemRing,
  takeSystemMute
} from './callkit'
export type { CallKitDoes } from './callkit'
export { multitaskingCamera } from './native'
export type { PipShows } from './pip'

export class MediaUnavailable extends Error {
  name = 'MediaUnavailable'
  constructor() {
    super('Calls need a newer build of Capy')
  }
}

export function available(): boolean {
  return native !== null && hasWorklet()
}

function permissionOf(response: {
  granted: boolean
  canAskAgain?: boolean
  status?: string
}): Permission {
  if (response.granted) return 'granted'
  return response.status === 'undetermined' ? 'undetermined' : 'denied'
}

export async function permissions(): Promise<{ mic: Permission; camera: Permission }> {
  const [mic, camera] = await Promise.all([
    Camera.getMicrophonePermissionsAsync(),
    Camera.getCameraPermissionsAsync()
  ])
  return { mic: permissionOf(mic), camera: permissionOf(camera) }
}

// on Android a request for a permission already given still runs the permission flow, about a second
export async function micAllowed(): Promise<boolean> {
  if ((await Camera.getMicrophonePermissionsAsync()).granted) return true
  return (await Camera.requestMicrophonePermissionsAsync()).granted
}

export async function cameraAllowed(): Promise<boolean> {
  if ((await Camera.getCameraPermissionsAsync()).granted) return true
  return (await Camera.requestCameraPermissionsAsync()).granted
}

export const requestMic = micAllowed
export const requestCamera = cameraAllowed

export function openPreview(opts: { camera?: boolean; facing?: Facing } = {}): Promise<Preview> {
  if (!available()) return Promise.reject(new MediaUnavailable())
  return open(opts)
}

export function startCall(roomId: string, opts: CallOptions): Promise<Call> {
  if (!available()) return Promise.reject(new MediaUnavailable())
  return start(roomId, opts)
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
if (__DEV__) require('./devtest')
