// The module's native views: someone's picture (VideoView: the frames the codec worklet decoded
// for that stream, scaled to this view's size), your own camera (SelfView: the capture session's
// preview, mirrored for the front camera) and a video message playing from a file (ClipView).
import { useEffect, useRef } from 'react'
import { PixelRatio, View } from 'react-native'
import type { LayoutChangeEvent, ViewStyle } from 'react-native'
import { requireNativeViewManager } from 'expo-modules-core'
import { native } from './native'
import { setWant } from './wants'
import type { SelfViewProps, VideoViewProps } from './types'

const NativeVideo: any = native ? requireNativeViewManager('CapyMedia', 'CapyVideoView') : null
const NativeSelf: any = native ? requireNativeViewManager('CapyMedia', 'CapySelfView') : null
const NativeClip: any = native ? requireNativeViewManager('CapyMedia', 'CapyClipView') : null

let views = 0

export function VideoView({ peer, track = 'camera', fit = 'cover', style }: VideoViewProps) {
  const stream = peer + '|' + track
  const id = useRef(0)
  if (id.current === 0) id.current = ++views
  useEffect(() => {
    const mine = id.current
    return () => setWant(stream, mine, null)
  }, [stream])
  if (!NativeVideo) return <View style={style} />
  const layout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout
    const scale = PixelRatio.get()
    setWant(stream, id.current, { width: width * scale, height: height * scale })
  }
  return (
    <NativeVideo
      streamKey={stream}
      fit={fit}
      style={style}
      onLayout={layout}
      pointerEvents='none'
      accessible={false}
    />
  )
}

export function SelfView({ style, fit = 'cover' }: SelfViewProps) {
  if (!NativeSelf) return <View style={style} />
  return <NativeSelf fit={fit} style={style} pointerEvents='none' accessible={false} />
}

export type ClipViewProps = {
  path: string | null
  playing: boolean
  fit?: 'cover' | 'contain'
  style?: ViewStyle
  onEnded?: () => void
  onSize?: (width: number, height: number) => void
  onError?: (message: string) => void
}

export function ClipView({
  path,
  playing,
  fit = 'cover',
  style,
  onEnded,
  onSize,
  onError
}: ClipViewProps) {
  if (!NativeClip) return <View style={style} />
  return (
    <NativeClip
      path={path}
      playing={playing}
      fit={fit}
      style={style}
      onEnded={() => onEnded?.()}
      onSize={(event: any) => onSize?.(event.nativeEvent.width, event.nativeEvent.height)}
      onClipError={(event: any) => onError?.(String(event.nativeEvent.message || ''))}
    />
  )
}
