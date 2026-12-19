// Nothing moves (the desktop's 10.8, ui/fit.js): a label that changes ("Copy invite" → "Copied",
// "Mute" → "Unmute") keeps the width of its longest variant. Every variant is laid out in the same
// box, the ones not shown with no height and no ink, so the box is as wide as the widest of them.
import { Pressable, View, type ViewStyle } from 'react-native'
import { T } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { Glyph } from './Glyph'

export function FitText({
  variants,
  shown,
  size = 14,
  weight = 600,
  color,
  align = 'center'
}: {
  variants: string[]
  shown: string
  size?: number
  weight?: 400 | 500 | 600 | 700 | 800
  color?: string
  align?: 'center' | 'left' | 'right'
}) {
  return (
    <View style={{ alignItems: align === 'center' ? 'center' : 'flex-start' }}>
      {variants.map((variant) => (
        <View
          key={variant}
          style={variant === shown ? undefined : { height: 0, opacity: 0, overflow: 'hidden' }}
          accessibilityElementsHidden={variant !== shown}
          importantForAccessibility={variant === shown ? 'auto' : 'no-hide-descendants'}
        >
          <T size={size} weight={weight} color={color} numberOfLines={1} align={align}>
            {variant}
          </T>
        </View>
      ))}
    </View>
  )
}

// mobile.css .btn.sm (36 high, 10 round; a pill on Android) whose label is one of `variants`
export function FitButton({
  variants,
  shown,
  icon,
  kind = 'default',
  onPress,
  disabled,
  accessibilityLabel,
  style
}: {
  variants: string[]
  shown: string
  icon?: string
  kind?: 'default' | 'primary' | 'ghost'
  onPress: () => void
  disabled?: boolean
  accessibilityLabel?: string
  style?: ViewStyle
}) {
  const theme = useTheme()
  // the controls' standard (M6): pressed a fill, off recoloured, never a fade
  const look = disabled
    ? {
        default: {
          bg: theme.btn2BgOff,
          on: theme.btn2BgOff,
          fg: theme.btn2InkOff,
          border: theme.btn2LineOff
        },
        primary: {
          bg: theme.btnPrimaryBgOff,
          on: theme.btnPrimaryBgOff,
          fg: theme.btnPrimaryInkOff,
          border: 'transparent'
        },
        ghost: { bg: 'transparent', on: 'transparent', fg: theme.text4, border: theme.border }
      }[kind]
    : {
        default: {
          bg: theme.btn2Bg,
          on: theme.btn2BgActive,
          fg: theme.text,
          border: theme.btn2Line
        },
        primary: {
          bg: theme.accent,
          on: theme.btnPrimaryBgActive,
          fg: theme.onAccent,
          border: 'transparent'
        },
        ghost: {
          bg: 'transparent',
          on: theme.accentSoft,
          fg: theme.accent,
          border: theme.accentBorder
        }
      }[kind]
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel ?? shown}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 36,
          paddingHorizontal: 12,
          borderRadius: theme.android ? 999 : 10,
          borderWidth: 1,
          borderColor: look.border,
          backgroundColor: pressed ? look.on : look.bg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6
        },
        style
      ]}
    >
      {icon ? <Glyph name={icon} size={18} color={look.fg} /> : null}
      <FitText variants={variants} shown={shown} color={look.fg} />
    </Pressable>
  )
}
