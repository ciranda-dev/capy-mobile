import { Children, useState, type ReactNode } from 'react'
import { View, type ViewStyle } from 'react-native'

const HIDDEN = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants' as const
}

export function Widest({
  variants,
  shown,
  style,
  stretch = true
}: {
  variants: ReactNode[]
  shown: number
  style?: ViewStyle
  stretch?: boolean
}) {
  return (
    <View
      style={[{ alignSelf: 'flex-start', alignItems: stretch ? 'stretch' : 'flex-start' }, style]}
    >
      {Children.toArray(variants).map((variant, index) =>
        index === shown ? (
          <View key={index}>{variant}</View>
        ) : (
          <View
            key={index}
            {...HIDDEN}
            pointerEvents='none'
            style={{ height: 0, overflow: 'hidden', opacity: 0 }}
          >
            {variant}
          </View>
        )
      )}
    </View>
  )
}

export function Tallest({
  variants,
  shown,
  style
}: {
  variants: ReactNode[]
  shown: number
  style?: ViewStyle
}) {
  const [heights, setHeights] = useState<number[]>([])
  const tallest = heights.length ? Math.max(...heights) : 0
  const list = Children.toArray(variants)
  return (
    <View style={[{ minHeight: tallest }, style]}>
      {list.map((variant, index) => (
        <View
          key={'m' + index}
          {...HIDDEN}
          pointerEvents='none'
          onLayout={(event) => {
            const height = Math.ceil(event.nativeEvent.layout.height)
            setHeights((before) => {
              if (before[index] === height) return before
              const next = [...before]
              next[index] = height
              return next
            })
          }}
          style={{ position: 'absolute', top: 0, start: 0, end: 0, opacity: 0 }}
        >
          {variant}
        </View>
      ))}
      {shown >= 0 && shown < list.length ? list[shown] : null}
    </View>
  )
}
