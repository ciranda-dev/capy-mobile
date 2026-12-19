/* global __DEV__ */
// Calls' sound and pictures on the phone (README.md): what the call area imports. available() is
// false in a build without the native module (modules/capy-media) or the codec worklet's bundle
// (npm run bundle:media), and then every call says so instead of pretending.
import { Camera } from 'expo-camera'
import { native } from './native'
import { hasWorklet } from './worklet'
import { openPreview as open, startCall as start } from './call'
import type { Call, CallOptions, Facing, Permission, Preview } from './types'

export type * from './types'
export { VideoView, SelfView } from './views'
export { tones } from './tones'
export type { RingDoes } from './native'
export { decodeClip } from './chat'
export {
  screenSupported,
  screenSupport,
  startScreen,
  stopScreen,
  screenOn,
  onScreen
} from './screen'
export type { ScreenState, ScreenEnd, ScreenWords } from './screen'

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

// Asked only when not given yet: on Android, a request for a permission already given still goes
// through the activity's permission flow (517 ms in a debug build, the JavaScript thread held
// about a second in a release one, each time a camera opened); reading it takes a few ms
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

// Dev builds: the measured run of devtest.ts, asked for with a file in the app's documents
// eslint-disable-next-line @typescript-eslint/no-require-imports
if (__DEV__) require('./devtest')
