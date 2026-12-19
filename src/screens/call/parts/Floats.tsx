// Reactions floating up from the tile of whoever sent them (desktop call/reactions.js
// createFloats): the emoji and the name under it, rising and fading in 2.6 s, from a random spot in
// the tile's middle half. With Reduce motion on they fade in place (spec §8)
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, View } from 'react-native'
import { T } from '../../../ui'
import type { Float } from '../state/session'
import type { Frames } from './Stage'

const FLOAT_FOR = 2600

export function Floats({
  floats,
  frames,
  stageTop
}: {
  floats: Float[]
  frames: Frames
  stageTop: number
}) {
  const [calm, setCalm] = useState(false)
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setCalm)
      .catch(() => {})
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setCalm)
    return () => sub.remove()
  }, [])
  return (
    <View
      pointerEvents='none'
      style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {floats.map((item) => (
        <One
          key={item.id}
          item={item}
          frame={item.key ? frames.get(item.key) : undefined}
          top={stageTop}
          calm={calm}
        />
      ))}
    </View>
  )
}

function One({
  item,
  frame,
  top,
  calm
}: {
  item: Float
  frame?: { x: number; y: number; width: number; height: number }
  top: number
  calm: boolean
}) {
  const progress = useRef(new Animated.Value(0)).current
  const place = useRef({
    x: frame ? frame.x + frame.width * (0.25 + Math.random() * 0.5) : 120 + Math.random() * 120,
    y: frame ? top + frame.y + frame.height - 70 : top + 300,
    drift: (Math.random() - 0.5) * 60
  }).current
  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: FLOAT_FOR, useNativeDriver: true }).start()
  }, [progress])
  const opacity = progress.interpolate({ inputRange: [0, 0.1, 0.75, 1], outputRange: [0, 1, 1, 0] })
  const translateY = calm ? 0 : progress.interpolate({ inputRange: [0, 1], outputRange: [0, -160] })
  const translateX = calm
    ? 0
    : progress.interpolate({ inputRange: [0, 1], outputRange: [0, place.drift] })
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: place.x - 24,
        top: place.y,
        width: 48,
        alignItems: 'center',
        opacity,
        transform: [{ translateY }, { translateX }]
      }}
    >
      <T size={30} lineHeight={36}>
        {item.emoji}
      </T>
      <T size={10.5} weight={600} color='#ffffff' numberOfLines={1}>
        {item.name}
      </T>
    </Animated.View>
  )
}
