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
