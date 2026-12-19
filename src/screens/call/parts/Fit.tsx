// Nothing moves (the desktop's 10.8, ui/fit.js fitLabel): a label that changes (Mute / Unmute,
// Test / Testing…, a count, a clock) keeps the width of its longest variant, so the boxes around
// it stay where they are in every language. The variants that aren't shown are laid out at no
// height: a column is as wide as its widest child, whatever its height.
import { View, type ViewStyle } from 'react-native'
import { T } from '../../../ui'

type TextProps = Omit<React.ComponentProps<typeof T>, 'children'>

export function Fit({
  shown,
  variants,
  style,
  ...text
}: TextProps & { shown: string; variants: string[]; style?: any; box?: ViewStyle }) {
  const others = variants.filter((variant) => variant !== shown)
  return (
    <View>
      <T {...text} style={style} numberOfLines={1}>
        {shown}
      </T>
      {others.map((variant, i) => (
        <View
          key={i}
          style={{ height: 0, overflow: 'hidden' }}
          accessibilityElementsHidden
          importantForAccessibility='no-hide-descendants'
        >
          <T {...text} style={style} numberOfLines={1}>
            {variant}
          </T>
        </View>
      ))}
    </View>
  )
}
