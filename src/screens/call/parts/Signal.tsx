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
