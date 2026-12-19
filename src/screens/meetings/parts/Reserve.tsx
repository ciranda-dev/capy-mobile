// Nothing moves (the desktop's 10.8): a box that changes what it says (Going, Maybe, Can't; Join;
// Save, Saving…) keeps the size of its longest variant, so nothing around it shifts when the state
// or the language changes. Every variant is laid out invisibly in the same box with no height (a
// column is as wide as its widest child), and the one shown sits over them at the box's end.
import type { ReactNode } from 'react'
import { View, type ViewStyle } from 'react-native'

export function Reserve({
  variants,
  children,
  align = 'flex-end',
  style
}: {
  variants: ReactNode[]
  children: ReactNode
  align?: 'flex-start' | 'center' | 'flex-end'
  style?: ViewStyle
}) {
  return (
    <View style={[{ alignItems: 'stretch' }, style]}>
      {variants.map((variant, i) => (
        <View
          key={i}
          style={{ height: 0, overflow: 'hidden', alignSelf: 'flex-start', opacity: 0 }}
          importantForAccessibility='no-hide-descendants'
          accessibilityElementsHidden
          pointerEvents='none'
        >
          {variant}
        </View>
      ))}
      <View style={{ alignItems: align }}>{children}</View>
    </View>
  )
}
