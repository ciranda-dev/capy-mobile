import { Text as RNText, type TextProps, type TextStyle, StyleSheet } from 'react-native'
import { useTheme } from '../theme/theme'
import { fonts, type Weight } from '../theme/tokens'

type Props = TextProps & {
  size?: number
  weight?: Weight
  mono?: boolean
  color?: string
  muted?: boolean // --text-3
  faint?: boolean // --text-4
  align?: TextStyle['textAlign']
  lineHeight?: number
}

// Text in Capy's type: Figtree in five weights, JetBrains Mono for times, tags, codes and counts
// (mobile.css .mono). Defaults to the design's body: 16 px, line height 1.35, --text
export function T({
  size = 16,
  weight = 400,
  mono = false,
  color,
  muted,
  faint,
  align,
  lineHeight,
  style,
  ...props
}: Props) {
  const theme = useTheme()
  const family = mono ? (weight >= 600 ? fonts.mono600 : fonts.mono500) : fonts[weight]
  const tint = color ?? (faint ? theme.text4 : muted ? theme.text3 : theme.text)
  return (
    <RNText
      {...props}
      style={StyleSheet.flatten([
        {
          fontFamily: family,
          fontSize: size,
          lineHeight: lineHeight ?? Math.round(size * 1.35),
          color: tint,
          textAlign: align
        },
        style
      ])}
    />
  )
}
