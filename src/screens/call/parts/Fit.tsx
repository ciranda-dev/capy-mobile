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
