// Zoom on what is shared, on this phone only (the phone's M9·b, the desktop's 1.0.12 zoom for a
// shared screen): pinch or double-tap zooms, a drag pans while zoomed, "Fit" goes back. The readout
// says the real zoom ("Zoom 150%"); nothing is sent to anyone. For switch and screen-reader users the
// box is an adjustable: increment and decrement zoom in and out, and activating it fits.
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { PanResponder, Pressable, View, type ViewStyle } from 'react-native'
import { t } from '../../../i18n'
import { Icon, T } from '../../../ui'
import { useDevPress } from '../../../dev/press'

const MIN = 1
const MAX = 5
const STEP = 0.5
const DOUBLE_TAP = 280 // ms between two taps that zoom

export type Zoom = { scale: number; x: number; y: number }

const FIT: Zoom = { scale: 1, x: 0, y: 0 }

export function ZoomBox({
  children,
  label,
  style,
  corner,
  before
}: {
  children: ReactNode
  label: string // what the box shows, for VoiceOver and TalkBack
  style?: ViewStyle
  corner?: ReactNode // the top end's buttons (Full screen, Minimize)
  before?: ReactNode // a chip before Fit (Following Ana)
}) {
  const [zoom, setZoom] = useState<Zoom>(FIT)
  const box = useRef({ width: 1, height: 1 })
  const gesture = useRef({
    start: FIT,
    distance: 0,
    pinching: false,
    moved: false,
    lastTap: 0
  })
  const latest = useRef(zoom)
  latest.current = zoom

  // keeps what is zoomed inside the box: no panning past its edges
  const clamp = (next: Zoom): Zoom => {
    const scale = Math.min(MAX, Math.max(MIN, next.scale))
    const maxX = ((scale - 1) * box.current.width) / 2
    const maxY = ((scale - 1) * box.current.height) / 2
    return {
      scale,
      x: Math.min(maxX, Math.max(-maxX, next.x)),
      y: Math.min(maxY, Math.max(-maxY, next.y))
    }
  }
  const set = (next: Zoom) => setZoom(clamp(next))
  const fit = () => setZoom(FIT)
  const by = (step: number) => set({ ...latest.current, scale: latest.current.scale + step })
  useDevPress('Zoom in', () => by(STEP))
  useDevPress(t('Fit'), fit)

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (event, g) =>
          event.nativeEvent.touches.length > 1 ||
          (latest.current.scale > 1 && Math.hypot(g.dx, g.dy) > 4),
        onPanResponderGrant: (event) => {
          const touches = event.nativeEvent.touches
          gesture.current.start = latest.current
          gesture.current.moved = false
          gesture.current.pinching = touches.length > 1
          gesture.current.distance =
            touches.length > 1
              ? Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY)
              : 0
        },
        onPanResponderMove: (event, g) => {
          const touches = event.nativeEvent.touches
          const state = gesture.current
          if (Math.hypot(g.dx, g.dy) > 4) state.moved = true
          if (touches.length > 1) {
            const distance = Math.hypot(
              touches[0].pageX - touches[1].pageX,
              touches[0].pageY - touches[1].pageY
            )
            if (!state.pinching || state.distance === 0) {
              state.pinching = true
              state.distance = distance
              state.start = latest.current
              return
            }
            state.moved = true
            set({ ...state.start, scale: state.start.scale * (distance / state.distance) })
          } else if (!state.pinching && latest.current.scale > 1) {
            set({ ...state.start, x: state.start.x + g.dx, y: state.start.y + g.dy })
          }
        },
        onPanResponderRelease: () => {
          const state = gesture.current
          if (state.moved || state.pinching) return
          const now = Date.now()
          if (now - state.lastTap < DOUBLE_TAP) {
            state.lastTap = 0
            if (latest.current.scale > 1) fit()
            else set({ scale: 2, x: 0, y: 0 })
          } else state.lastTap = now
        },
        onPanResponderTerminationRequest: () => true
      }),
    []
  )

  const percent = Math.round(zoom.scale * 100)
  return (
    <View
      style={[{ flex: 1, overflow: 'hidden' }, style]}
      onLayout={(event) => {
        box.current = event.nativeEvent.layout
      }}
    >
      <View
        {...responder.panHandlers}
        accessible
        accessibilityRole='adjustable'
        accessibilityLabel={label}
        accessibilityValue={{ text: t('Zoom {percent}%', { percent }) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
        onAccessibilityAction={(event) => {
          const name = event.nativeEvent.actionName
          if (name === 'increment') by(STEP)
          else if (name === 'decrement') by(-STEP)
          else fit()
        }}
        style={{
          flex: 1,
          transform: [{ translateX: zoom.x }, { translateY: zoom.y }, { scale: zoom.scale }]
        }}
      >
        {children}
      </View>
      <View
        pointerEvents='box-none'
        style={{
          position: 'absolute',
          top: 8,
          start: 8,
          end: 8,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6
        }}
      >
        {before}
        {zoom.scale !== 1 ? (
          <Chip text={t('Zoom {percent}%', { percent })} mono accessible={false} />
        ) : null}
        <Chip icon='plus' text={t('Fit')} onPress={fit} label={t('Fit')} />
        <View style={{ flex: 1 }} pointerEvents='none' />
        {corner}
      </View>
    </View>
  )
}

// A dark chip over the picture (mobile.css .stage chips): 30 drawn, 44 to the finger
export function Chip({
  text,
  icon,
  mono,
  onPress,
  label,
  accessible = true
}: {
  text: string
  icon?: string
  mono?: boolean
  onPress?: () => void
  label?: string
  accessible?: boolean
}) {
  const body = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 30,
        paddingHorizontal: 10,
        borderRadius: 999,
        backgroundColor: 'rgba(10,9,18,0.72)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)'
      }}
    >
      {icon ? <Icon name={icon} size={14} color='#f2eef8' /> : null}
      <T size={12.5} weight={600} mono={mono} color='#f2eef8' numberOfLines={1}>
        {text}
      </T>
    </View>
  )
  if (!onPress) {
    return (
      <View accessible={accessible} accessibilityLabel={label ?? text}>
        {body}
      </View>
    )
  }
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label ?? text}
      onPress={onPress}
      hitSlop={7}
    >
      {body}
    </Pressable>
  )
}

// A round button in the shared tile's corner (Full screen, Minimize): 36 drawn, 44 to the finger
export function CornerButton({
  icon,
  label,
  onPress
}: {
  icon: string
  label: string
  onPress: () => void
}) {
  useDevPress(label, onPress)
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? 'rgba(51,47,74,0.95)' : 'rgba(10,9,18,0.72)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)'
      })}
    >
      <Icon name={icon} size={18} color='#f2eef8' />
    </Pressable>
  )
}
