import { useMemo, useRef, useState } from 'react'
import { PanResponder, Platform, Pressable, View, type GestureResponderEvent } from 'react-native'
import { t } from '../i18n'
import { useDevPress } from '../dev/press'
import { lensOf, pinchZoom, stepZoom, zoomPercent, ZOOM_STEP } from '../lib/cameraZoom'
import { Icon } from './Icon'

const LENS = lensOf(Platform.OS)

const spread = (event: GestureResponderEvent) => {
  const [a, b] = event.nativeEvent.touches
  return a && b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0
}

export function useCameraZoom() {
  const [zoom, setZoom] = useState(0)
  const latest = useRef(zoom)
  latest.current = zoom
  const pinch = useRef({ start: 0, distance: 0 })
  const handlers = useMemo(() => {
    const two = (event: GestureResponderEvent) => event.nativeEvent.touches.length > 1
    const begin = (event: GestureResponderEvent) => {
      pinch.current = { start: latest.current, distance: spread(event) }
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: two,
      onMoveShouldSetPanResponder: two,
      onPanResponderGrant: begin,
      onPanResponderStart: begin,
      onPanResponderEnd: begin,
      onPanResponderMove: (event) => {
        const { start, distance } = pinch.current
        const now = spread(event)
        if (!now || !distance) begin(event)
        else setZoom(pinchZoom(start, now / distance, LENS))
      },
      onPanResponderTerminationRequest: () => false
    }).panHandlers
  }, [])
  const by = (step: number) => setZoom((now) => stepZoom(now, step, LENS))
  return { zoom, handlers, by, percent: zoomPercent(zoom, LENS) }
}

export function ZoomButtons({ zoom, by }: { zoom: number; by: (step: number) => void }) {
  return (
    <View
      pointerEvents='box-none'
      style={{ position: 'absolute', end: 12, top: '50%', marginTop: -40, gap: 8 }}
    >
      <ZoomButton
        icon='plus'
        label={t('Zoom in')}
        disabled={zoom >= LENS.max}
        onPress={() => by(ZOOM_STEP)}
      />
      <ZoomButton
        icon='minus'
        label={t('Zoom out')}
        disabled={zoom <= 0}
        onPress={() => by(-ZOOM_STEP)}
      />
    </View>
  )
}

function ZoomButton({
  icon,
  label,
  disabled,
  onPress
}: {
  icon: string
  label: string
  disabled: boolean
  onPress: () => void
}) {
  useDevPress(label, disabled ? null : onPress)
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
        backgroundColor: pressed ? 'rgba(51,47,74,0.95)' : 'rgba(10,9,18,0.72)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)'
      })}
    >
      <Icon name={icon} size={18} color='#f2eef8' />
    </Pressable>
  )
}
