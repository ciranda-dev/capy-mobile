// voice and video formats match the desktop's byte for byte, so a message plays on both
import type { ComponentType } from 'react'
import type { ViewStyle } from 'react-native'
import { media } from '../../../media/chat'

export type Recorded = {
  pieces: string[]
  duration: number
  waveform?: number[]
  width?: number
  height?: number
}

export interface VoiceRecording {
  elapsed(): number
  level(): number
  stop(): Promise<Recorded | null>
  cancel(): void
}

export interface AudioPlayer {
  load(links: string[]): Promise<void>
  play(): Promise<void>
  pause(): void
  seek(ms: number): void
  setRate(rate: number): void
  position(): number
  duration(): number
  playing(): boolean
  onChange(fn: () => void): () => void
  release(): void
}

export type CameraFacing = 'front' | 'back'

export interface VideoRecording {
  elapsed(): number
  full?(): boolean
  left?(): number | null
  stop(): Promise<Recorded | null>
  cancel(): void
}

export type CameraProps = {
  facing: CameraFacing
  style?: ViewStyle
  onReady?: () => void
  onError?: (message: string) => void
}

export type CameraHandle = {
  startVideo(): Promise<VideoRecording>
  takePhoto(): Promise<{ uri: string; width: number; height: number } | null>
}

export type ClipVideoProps = {
  links: (string | null)[]
  done: boolean
  playing: boolean
  style?: ViewStyle
  onEnded?: () => void
  onSize?: (width: number, height: number) => void
  onError?: (message: string) => void
}

export type Media = {
  startVoice(): Promise<VoiceRecording>
  audioPlayer(): AudioPlayer
  Camera: ComponentType<CameraProps & { ref?: any }>
  ClipVideo: ComponentType<ClipVideoProps>
  posterOf?(link: string): Promise<{ uri: string; width: number; height: number } | null>
  localClip?(pieces: string[]): Promise<string[]>
  decodeClip?(links: string[]): Promise<{ samples: Float32Array | Int16Array; rate: number }>
  warm?(): void
}

export function getMedia(): Media | null {
  return media
}
