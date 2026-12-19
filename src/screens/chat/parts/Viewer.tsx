// A message's photos full size, one at a time (the desktop's ui/viewer.js): swipe between them,
// pinch to zoom and drag the zoomed photo, a double tap zooms in or back, a swipe down (while it
// isn't zoomed) pulls the photo away and closes; Save puts the photo in the share sheet (spec §7).
// Videos open here too, playing with the system's controls (expo-video, its VideoView and
// useVideoPlayer as the docs show), from the room's blob server, which answers range requests. The
// same viewer opens a room's picture (Room info) and a person's photo (their card), 0.0.3 item 9:
// one item, its name under it, nothing to save.
import { useMemo, useRef, useState } from 'react'
import {
  Animated,
  FlatList,
  Image,
  Modal,
  PanResponder,
  Pressable,
  View,
  useWindowDimensions,
  type GestureResponderEvent
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { VideoView, useVideoPlayer } from 'expo-video'
import { t } from '../../../i18n'
import { Icon, T } from '../../../ui'
import { saveToCache } from '../lib/files'
import { sizeOf } from '../lib/words'
import { Sharing } from './native'
import { useDevPress } from '../../../dev/press'

export type ViewerItem = {
  uri: string // the full file's link, or its preview while that isn't here
  video?: boolean
  name: string
  width?: number
  height?: number
  size?: number
  link?: string | null // what Save downloads
}

const MAX_ZOOM = 4
const PULL_CLOSE = 110 // dp down that closes on letting go
const PULL_FLICK = 0.7 // dp/ms: a flick down closes sooner

function distance(event: GestureResponderEvent) {
  const [a, b] = event.nativeEvent.touches
  if (!a || !b) return 0
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY)
}

type Pull = {
  move: (dy: number) => void // the finger pulling the photo down, while it isn't zoomed
  end: (dy: number, vy: number) => void // let go: close, or back into place
}

function ZoomImage({
  uri,
  width,
  height,
  onZoom,
  pull
}: {
  uri: string
  width: number
  height: number
  onZoom: (zoomed: boolean) => void
  pull: Pull
}) {
  const scale = useRef(new Animated.Value(1)).current
  const x = useRef(new Animated.Value(0)).current
  const y = useRef(new Animated.Value(0)).current
  const state = useRef({
    scale: 1,
    x: 0,
    y: 0,
    start: 0,
    base: 1,
    bx: 0,
    by: 0,
    lastTap: 0,
    pulling: false
  })
  const pullRef = useRef(pull)
  pullRef.current = pull

  const set = (next: { scale: number; x: number; y: number }, animate = false) => {
    const s = Math.max(1, Math.min(MAX_ZOOM, next.scale))
    // the photo never leaves the screen: at most half of what it grew, each way
    const mx = ((s - 1) * width) / 2
    const my = ((s - 1) * height) / 2
    const nx = Math.max(-mx, Math.min(mx, next.x))
    const ny = Math.max(-my, Math.min(my, next.y))
    state.current.scale = s
    state.current.x = nx
    state.current.y = ny
    if (animate) {
      Animated.parallel([
        Animated.spring(scale, { toValue: s, useNativeDriver: true }),
        Animated.spring(x, { toValue: nx, useNativeDriver: true }),
        Animated.spring(y, { toValue: ny, useNativeDriver: true })
      ]).start()
    } else {
      scale.setValue(s)
      x.setValue(nx)
      y.setValue(ny)
    }
    onZoom(s > 1.01)
  }

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (event) => event.nativeEvent.touches.length === 2,
        // two fingers (a pinch), a drag of the zoomed photo, or one finger pulling down (swipe to
        // close) while it isn't zoomed; a sideways drag stays the list's (the next photo)
        onMoveShouldSetPanResponder: (event, gesture) =>
          event.nativeEvent.touches.length === 2 ||
          (state.current.scale > 1.01 && (Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4)) ||
          (state.current.scale <= 1.01 &&
            gesture.dy > 10 &&
            Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.5),
        onPanResponderGrant: (event) => {
          const s = state.current
          s.start = distance(event)
          s.base = s.scale
          s.bx = s.x
          s.by = s.y
          s.pulling = false
        },
        onPanResponderMove: (event, gesture) => {
          const s = state.current
          if (event.nativeEvent.touches.length === 2) {
            if (s.pulling) {
              s.pulling = false
              pullRef.current.end(0, 0)
            }
            const now = distance(event)
            if (!s.start) {
              s.start = now
              s.base = s.scale
            }
            set({ scale: (s.base * now) / (s.start || now), x: s.x, y: s.y })
          } else if (s.scale > 1.01) {
            set({ scale: s.scale, x: s.bx + gesture.dx, y: s.by + gesture.dy })
          } else {
            s.pulling = true
            pullRef.current.move(Math.max(0, gesture.dy))
          }
        },
        onPanResponderRelease: (_, gesture) => {
          const s = state.current
          s.start = 0
          if (s.pulling) {
            s.pulling = false
            pullRef.current.end(Math.max(0, gesture.dy), gesture.vy)
          }
        },
        onPanResponderTerminate: () => {
          const s = state.current
          s.start = 0
          if (s.pulling) {
            s.pulling = false
            pullRef.current.end(0, 0)
          }
        },
        onPanResponderTerminationRequest: () =>
          state.current.scale <= 1.01 && !state.current.pulling
      }),
    [width, height]
  )

  // A double tap zooms in where it is, or back out
  const tap = (event: GestureResponderEvent) => {
    const s = state.current
    const now = Date.now()
    if (now - s.lastTap < 280) {
      s.lastTap = 0
      if (s.scale > 1.01) set({ scale: 1, x: 0, y: 0 }, true)
      else {
        const { locationX, locationY } = event.nativeEvent
        set(
          { scale: 2.5, x: (width / 2 - locationX) * 1.5, y: (height / 2 - locationY) * 1.5 },
          true
        )
      }
      return
    }
    s.lastTap = now
  }

  return (
    <View style={{ width, height, overflow: 'hidden' }} {...responder.panHandlers}>
      <Pressable onPress={tap} style={{ flex: 1 }} accessible={false}>
        <Animated.View
          style={{
            flex: 1,
            transform: [{ translateX: x }, { translateY: y }, { scale }]
          }}
        >
          <Image source={{ uri }} style={{ width, height }} resizeMode='contain' />
        </Animated.View>
      </Pressable>
    </View>
  )
}

function VideoItem({ uri, width, height }: { uri: string; width: number; height: number }) {
  const player = useVideoPlayer(uri, (p) => {
    p.play()
  })
  return (
    <VideoView
      player={player}
      style={{ width, height }}
      nativeControls
      contentFit='contain'
      fullscreenOptions={{ enable: false }}
    />
  )
}

export function Viewer({
  items,
  at,
  onClose
}: {
  items: ViewerItem[] | null
  at: number
  onClose: () => void
}) {
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const [index, setIndex] = useState(at)
  const [zoomed, setZoomed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const list = items || []
  const item = list[index] || list[0]
  useDevPress(t('Close'), items ? onClose : null) // a dev build's press with no tap

  // Swipe down to close: the photo follows the finger down, shrinking a little, while the black
  // behind it and the chrome fade; past PULL_CLOSE (or a flick) it goes on down and closes, else
  // it springs back into place
  const pulled = useRef(new Animated.Value(0)).current
  const closing = useRef(false)
  const pull = useMemo<Pull>(
    () => ({
      move: (dy) => pulled.setValue(dy),
      end: (dy, vy) => {
        if (closing.current) return
        if (dy > PULL_CLOSE || (dy > 24 && vy > PULL_FLICK)) {
          closing.current = true
          Animated.timing(pulled, {
            toValue: height,
            duration: 180,
            useNativeDriver: true
          }).start(() => {
            closing.current = false
            pulled.setValue(0)
            onClose()
          })
        } else {
          Animated.spring(pulled, { toValue: 0, useNativeDriver: true }).start()
        }
      }
    }),
    [height, onClose, pulled]
  )
  const fade = pulled.interpolate({
    inputRange: [0, PULL_CLOSE, height],
    outputRange: [1, 0.55, 0],
    extrapolate: 'clamp'
  })
  const chrome = pulled.interpolate({
    inputRange: [0, 40],
    outputRange: [1, 0],
    extrapolate: 'clamp'
  })
  const shrink = pulled.interpolate({
    inputRange: [0, PULL_CLOSE],
    outputRange: [1, 0.92],
    extrapolate: 'clamp'
  })

  const save = async () => {
    if (!item?.link || saving) return
    setSaving(true)
    setFailed(false)
    try {
      const file = await saveToCache(item.link, item.name)
      await Sharing.shareAsync(file.uri, { dialogTitle: item.name })
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      visible={items !== null}
      transparent
      animationType='fade'
      onRequestClose={onClose}
      supportedOrientations={['portrait', 'landscape']}
    >
      <View style={{ flex: 1, backgroundColor: 'transparent' }}>
        <Animated.View
          pointerEvents='none'
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: '#000',
            opacity: fade
          }}
        />
        <Animated.View style={{ flex: 1, transform: [{ translateY: pulled }, { scale: shrink }] }}>
          <FlatList
            data={list}
            horizontal
            pagingEnabled
            scrollEnabled={!zoomed}
            initialScrollIndex={Math.min(at, Math.max(0, list.length - 1))}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            keyExtractor={(entry, i) => entry.uri + i}
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(event) =>
              setIndex(Math.round(event.nativeEvent.contentOffset.x / width))
            }
            renderItem={({ item: entry, index: i }) =>
              entry.video ? (
                i === index ? (
                  <VideoItem uri={entry.uri} width={width} height={height} />
                ) : (
                  <View style={{ width, height }} />
                )
              ) : (
                <ZoomImage
                  uri={entry.uri}
                  width={width}
                  height={height}
                  onZoom={setZoomed}
                  pull={pull}
                />
              )
            }
          />
        </Animated.View>
        <Animated.View
          pointerEvents='box-none'
          style={{
            position: 'absolute',
            top: insets.top + 6,
            left: 0,
            right: 0,
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 12,
            gap: 8,
            opacity: chrome
          }}
        >
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Close')}
            onPress={onClose}
            style={dark}
          >
            <Icon name='x' color='#fff' />
          </Pressable>
          <View style={{ flex: 1 }} />
          {list.length > 1 ? (
            <T size={14} weight={600} mono color='#fff'>
              {t('{at} of {count}', { at: index + 1, count: list.length })}
            </T>
          ) : null}
          {item?.link ? (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={t('Save')}
              onPress={save}
              disabled={saving}
              style={[dark, { opacity: saving ? 0.6 : 1 }]}
            >
              <Icon name={failed ? 'warn' : 'download'} color='#fff' />
            </Pressable>
          ) : null}
        </Animated.View>
        {item ? (
          <Animated.View
            pointerEvents='none'
            style={{
              position: 'absolute',
              left: 16,
              right: 16,
              bottom: insets.bottom + 12,
              alignItems: 'center',
              opacity: chrome
            }}
          >
            <T size={13} color='#fff' numberOfLines={1}>
              {item.name}
            </T>
            {(() => {
              const line = failed
                ? t("Couldn't save it. Try again")
                : (item.width && item.height ? `${item.width}×${item.height} · ` : '') +
                  (item.size ? sizeOf(item.size) : '')
              return line ? (
                <T size={12} mono color='rgba(255,255,255,0.7)'>
                  {line}
                </T>
              ) : null
            })()}
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  )
}

// A picture of its own (a room's, a person's) full size, in the one viewer: a tap on the avatar
// opens it, with the name under it and nothing to save
export function usePictureViewer() {
  const [open, setOpen] = useState<ViewerItem | null>(null)
  const viewer = open ? <Viewer items={[open]} at={0} onClose={() => setOpen(null)} /> : null
  return {
    viewer,
    open: (uri: string, name: string) => setOpen({ uri, name })
  }
}

const dark = {
  width: 44,
  height: 44,
  borderRadius: 22,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  backgroundColor: 'rgba(0,0,0,0.45)'
}
