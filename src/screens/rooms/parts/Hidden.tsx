import type { ReactNode } from 'react'
import { View, type ViewStyle } from 'react-native'
import { useTheme } from '../../../theme/theme'

export function Hidden({
  on,
  children,
  style
}: {
  on: boolean
  children: ReactNode
  style?: ViewStyle
}) {
  const theme = useTheme()
  if (!on) return <View style={style}>{children}</View>
  return (
    <View style={style} accessibilityElementsHidden importantForAccessibility='no-hide-descendants'>
      <View style={{ opacity: 0 }}>{children}</View>
      <View
        style={{
          position: 'absolute',
          top: 4,
          bottom: 4,
          start: 0,
          end: '15%',
          borderRadius: 6,
          backgroundColor: theme.surface2
        }}
      />
    </View>
  )
}
