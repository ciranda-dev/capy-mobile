// The media area's types: what the call area codes against (README.md). The chat's are in
// src/screens/chat/parts/media.ts, written by the chat area and implemented in chat.ts.
import type { ViewStyle } from 'react-native'

export type Facing = 'front' | 'back'
export type Route = 'earpiece' | 'speaker' | 'bluetooth' | 'wired'
export type Permission = 'granted' | 'denied' | 'undetermined'
export type Track = 'camera' | 'screen'
// 'effect-stopped' (1.0.20): the background effect stopped and your camera went off for the others
export type Problem = 'mic-gone' | 'voice-broken' | 'camera-broken' | 'effect-stopped'
// Whether your camera gives frames while it is on (0.0.4): null while it does (or is off),
// 'restarting' while it starts again by itself, 'stalled' once that brought none back
export type CameraState = null | 'restarting' | 'stalled'

export interface Preview {
  onLevel(fn: (level: number) => void): () => void
  camera(): boolean
  facing(): Facing
  setCamera(on: boolean): Promise<boolean>
  flip(): Promise<Facing>
  route(): Route
  routes(): Route[]
  setRoute(route: Route): Promise<void>
  onRoute(fn: (route: Route, routes: Route[]) => void): () => void
  close(): void
}

export type CallOptions = {
  camera?: boolean
  muted?: boolean
  facing?: Facing
  preview?: Preview | null
  // Keep the call running with the screen locked or another app in front (Settings'
  // keepCallInBackground; default true): iOS keeps its audio session, Android its foreground service
  keepAlive?: boolean
  // Settings' handsetMode (0.0.11; default true): held to the ear with the camera off, the sound
  // goes to the earpiece and the screen turns off, and back when it comes away (handset-rules.ts)
  handset?: boolean
  // Android's ongoing notification while the call runs (a foreground service needs one)
  notification: { title: string; text: string }
}

export interface Call {
  readonly roomId: string
  muted(): boolean
  setMuted(muted: boolean): void
  camera(): boolean
  facing(): Facing
  setCamera(on: boolean): Promise<boolean>
  flip(): Promise<Facing>
  route(): Route
  routes(): Route[]
  setRoute(route: Route): Promise<void>
  onRoute(fn: (route: Route, routes: Route[]) => void): () => void
  // 0.0.11, handset mode: route() is where the sound is; pickedRoute() what the person picked (or
  // the system chose), which the Sound sheet shows checked, also while the phone is at the ear
  pickedRoute(): Route
  handset(): boolean // the sound is on the earpiece because the phone is at the ear
  setHandsetMode(on: boolean): void // Settings' switch changed during the call
  // the earpiece's turn started (back null) or ended; back: the route the sound went back to, when
  // the call screen says so ("Back on speaker"; null when it didn't move)
  onHandset(fn: (back: Route | null) => void): () => void
  onLevel(fn: (key: string, level: number) => void): () => void
  onTalking(fn: (talking: boolean, muted: boolean) => void): () => void
  onVideo(
    fn: (key: string, track: Track, size: { width: number; height: number } | null) => void
  ): () => void
  onProblem(fn: (what: Problem) => void): () => void
  cameraNow(): CameraState
  onCameraState(fn: (state: CameraState) => void): () => void
  // Each 20 ms of your microphone at 48 kHz mono, before any filter, while unmuted (a transcript).
  // needed() false: the piece still comes, empty, so nothing is converted that nobody reads
  onSamples(fn: (samples: Float32Array) => void, needed?: () => boolean): () => void
  setKeepAlive(on: boolean): void
  stop(): void
}

export type VideoViewProps = {
  peer: string
  track?: Track
  fit?: 'cover' | 'contain'
  style?: ViewStyle
}

export type SelfViewProps = {
  style?: ViewStyle
  fit?: 'cover' | 'contain'
}
