// Nothing moves (the desktop's 10.8, ui/fit.js): a label whose words change (Sent → Delivered →
// Seen, Download again → Downloading…) keeps the width of its longest variant, so the box around it
// never resizes. Every variant is laid out, unseen and with no height, in the same box; the one shown
// sits on top of them.
import { View, type ViewStyle } from 'react-native'
import { T } from '../../../ui'
import type { Weight } from '../../../theme/tokens'

export function FitText({
  shown,
  variants,
  size,
  weight,
  mono,
  color,
  style,
  align
}: {
  shown: string
  variants: string[]
  size?: number
  weight?: Weight
  mono?: boolean
  color?: string
  style?: ViewStyle
  align?: 'left' | 'center' | 'right'
}) {
  return (
    <View style={style}>
      <View
        style={{ height: 0, overflow: 'hidden' }}
        importantForAccessibility='no-hide-descendants'
        accessibilityElementsHidden
      >
        {variants.map((text, i) => (
          <T key={i} size={size} weight={weight} mono={mono} numberOfLines={1}>
            {text}
          </T>
        ))}
      </View>
      <T size={size} weight={weight} mono={mono} color={color} numberOfLines={1} align={align}>
        {shown}
      </T>
    </View>
  )
}
