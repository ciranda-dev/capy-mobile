import type { ViewStyle } from 'react-native'

export type Facing = 'front' | 'back'
export type Route = 'earpiece' | 'speaker' | 'bluetooth' | 'wired'
export type Permission = 'granted' | 'denied' | 'undetermined'
export type Track = 'camera' | 'screen'
export type Problem = 'mic-gone' | 'voice-broken' | 'camera-broken' | 'effect-stopped' | 'noise-off'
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
  keepAlive?: boolean
  handset?: boolean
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
  pickedRoute(): Route
  handset(): boolean
  setHandsetMode(on: boolean): void
  onHandset(fn: (back: Route | null) => void): () => void
  onLevel(fn: (key: string, level: number) => void): () => void
  onTalking(fn: (talking: boolean, muted: boolean) => void): () => void
  onVideo(
    fn: (key: string, track: Track, size: { width: number; height: number } | null) => void
  ): () => void
  onProblem(fn: (what: Problem) => void): () => void
  cameraNow(): CameraState
  onCameraState(fn: (state: CameraState) => void): () => void
  onSamples(fn: (samples: Float32Array) => void, needed?: () => boolean): () => void
  setKeepAlive(on: boolean): void
  takeMic(): boolean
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
