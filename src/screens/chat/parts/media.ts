// What the chat needs from the media area (src/media/, the media agent's) to record and play voice
// and video messages, written down here until src/media/chat.ts exports it. The formats are the
// desktop's, byte for byte, so a phone's message plays on a computer and the other way round:
// - a voice message is WebM with Opus (renderer/js/views/chat/voice.js: MediaRecorder,
//   'audio/webm;codecs=opus', 48 kbps, one piece a second), 48 waveform bars of 0–100 and its
//   length in ms (rules.clipMetaOf); it goes as recorded (1.0.17: no voice filter)
// - a video message is WebM with VP8 and Opus (clips.js CLIP_MIME 'video/webm;codecs="vp8,opus"'),
//   one piece a second, at most BYTES.clip (10 MB since 1.0.15) and 2 minutes (recorder.js)
// Both go to the worker as clip-start / clip-chunk (base64 pieces, in order) / clip-end, which
// lib/clips.ts does; media only records and plays. Playing gets the pieces' blob-server links in
// order (the worker's 'clip' answer to get-clip), as the docs' Hyperblobs + hypercore-blob-server
// guides serve them.
import type { ComponentType } from 'react'
import type { ViewStyle } from 'react-native'
import { media } from '../../../media/chat'

export type Recorded = {
  pieces: string[] // base64 WebM pieces, in order
  duration: number // ms, measured from the recording itself
  waveform?: number[] // a voice message's 48 bars, 0–100
  width?: number // a video message's picture
  height?: number
}

export interface VoiceRecording {
  elapsed(): number // ms since it started
  level(): number // 0–1, the microphone's level now (the live bars)
  stop(): Promise<Recorded | null> // null when nothing was recorded
  cancel(): void // throws it away; nothing was sent
}

export interface AudioPlayer {
  // the pieces' links, in order; resolves once it can play from the start
  load(links: string[]): Promise<void>
  play(): Promise<void>
  pause(): void
  seek(ms: number): void
  setRate(rate: number): void
  position(): number // ms
  duration(): number // ms, 0 until known
  playing(): boolean
  onChange(fn: () => void): () => void // position, play, pause, end
  release(): void
}

export type CameraFacing = 'front' | 'back'

export interface VideoRecording {
  elapsed(): number
  // it reached the most a video message holds (BYTES.clip less a piece's room): no more frames go in
  full?(): boolean
  // ms until it is full, at the rate its pieces came so far; null until two pieces came (1.0.15)
  left?(): number | null
  stop(): Promise<Recorded | null>
  cancel(): void
}

// The camera's live picture, and what it records (a video message) or takes (a photo, a JPEG file
// the chat sends as a picked photo)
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

// A video message playing from its pieces (the stage of the bubble and the review step)
export type ClipVideoProps = {
  links: (string | null)[] // the pieces' links in order
  done: boolean // the clip ended (no more pieces will come)
  playing: boolean
  style?: ViewStyle
  onEnded?: () => void
  onSize?: (width: number, height: number) => void
  onError?: (message: string) => void
}

export type Media = {
  startVoice(): Promise<VoiceRecording> // rejects with { name: 'NotAllowedError' } when refused
  audioPlayer(): AudioPlayer
  Camera: ComponentType<CameraProps & { ref?: any }>
  ClipVideo: ComponentType<ClipVideoProps>
  // a frame of the first piece, half a second in, for the bubble before Play (clips.js poster)
  posterOf?(link: string): Promise<{ uri: string; width: number; height: number } | null>
  // the review step plays the recording before it's sent: pieces still on the phone
  localClip?(pieces: string[]): Promise<string[]>
  // a voice message's sound as PCM, for Whisper (Transcribe, src/ai transcribeSamples)
  decodeClip?(links: string[]): Promise<{ samples: Float32Array | Int16Array; rate: number }>
  // gets the recorders ready ahead of a first use, opening nothing (a held mic records at once)
  warm?(): void
}

// The media area's primitives, or null while they aren't in this build (the players then say they
// can't play, and the mic and the camera's video don't record)
export function getMedia(): Media | null {
  return media
}
