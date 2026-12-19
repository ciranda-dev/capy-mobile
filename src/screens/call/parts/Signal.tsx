// The signal (mobile.css .sig): four bars, green (good), amber (so-so) or red (poor), lit as the
// desktop's connection.js lights them (good 4, so-so 2, poor 1), the rest at a quarter. Never colour
// alone: it carries its words for VoiceOver / TalkBack, and a tap says why (quality.js whyOf)
import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { levelOf, litOf } from '../lib/connection'

const HEIGHTS = [5, 8, 11, 14]

export function Signal({
  level,
  label,
  scale = 1,
  onPress,
  dim = false
}: {
  level: unknown
  label?: string
  scale?: number
  onPress?: () => void
  // With no level known: nothing (a tile's corner), or the four bars unlit in the quiet ink (a
  // card's tile, which would otherwise be an empty square)
  dim?: boolean
}) {
  const theme = useTheme()
  const known = levelOf(level)
  if (!known && !dim) return null
  const color = !known
    ? theme.text3
    : known === 'good'
      ? theme.connGood
      : known === 'fair'
        ? theme.connFair
        : theme.connPoor
  const lit = known ? litOf(known) : 0
  const bars = (
    <View
      style={{ flexDirection: 'row', gap: 2 * scale, alignItems: 'flex-end', height: 14 * scale }}
      accessible={!onPress}
      accessibilityLabel={label}
    >
      {HEIGHTS.map((height, i) => (
        <View
          key={i}
          style={{
            width: 3 * scale,
            height: height * scale,
            borderRadius: 1,
            backgroundColor: color,
            opacity: i < lit ? 1 : 0.25
          }}
        />
      ))}
    </View>
  )
  if (!onPress) return bars
  return (
    <Pressable accessibilityRole='button' accessibilityLabel={label} onPress={onPress} hitSlop={12}>
      {bars}
    </Pressable>
  )
}
