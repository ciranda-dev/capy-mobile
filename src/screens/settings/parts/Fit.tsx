// Nothing moves (the desktop's 10.8, ui/fit.js): a box that says one of a few things takes the
// size of the largest of them from the start, so a switch, Copy → Copied ✓, Show → Hide or a
// result line never resizes a box or shifts what is next to it.
// - Widest: the width of the widest variant (a button's or a chip's label). Every variant is laid
//   out in the same column; all but the one shown are cut to no height, so the column is as wide
//   as the widest and as tall as the one shown, which stretches to that width.
// - Tallest: the height of the tallest variant (a hint line that wraps). Every variant is laid out
//   unseen over the one shown, at the same width, and the box keeps the tallest height measured.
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
