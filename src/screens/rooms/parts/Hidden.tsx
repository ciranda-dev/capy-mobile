// The privacy screen (10.15) over a line of text: while it's on, the words are covered by a quiet
// bar of the same size (nothing moves when it goes on or off, 10.8) and a screen reader doesn't read
// them. The desktop blurs with CSS; React Native has no blur without a native module, so a bar.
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
