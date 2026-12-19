import {
  Children,
  Fragment,
  cloneElement,
  isValidElement,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from 'react-native'
import { useTheme, type Theme } from '../theme/theme'
import { T } from './Text'
import { Icon } from './Icon'
import { Fit, type Said } from './Fit'
import { useDevPress } from '../dev/press'

// The kinds of the controls' standard (1.0.12, 16.7; the phone's M6): 'default' the secondary (a tonal fill), 'primary' one per view (the accent, flat),
// 'quiet' the ways out (Cancel, Back, Skip: text-2 ink, a fill only while pressed), 'danger' what
// destroys or removes (a tonal red block, never solid), and for calls only 'hangup' (Leave,
// Decline: solid red), 'join' (Join call: solid green) and 'stage' (the call bar's circles over
// video). 'green' is 'join' by its old name, 'ghost' the accent outline; both kept as they were
export type ButtonKind =
  'default' | 'primary' | 'green' | 'danger' | 'ghost' | 'quiet' | 'hangup' | 'join' | 'stage'

type Props = {
  label: string
  onPress?: () => void
  kind?: ButtonKind // .btn, .btn--p, .btn--q, .btn--d, .btn--hang, .btn--join, .btn--stage
  small?: boolean // .btn--sm: 36 high, in dense rows and never alone
  xl?: boolean // .btn--xl: 56 high, a card's one action
  wide?: boolean // .btn--wide
  icon?: string
  iconAfter?: string
  // Recoloured to the off tokens, never faded (a line beside it says why)
  disabled?: boolean
  // The label stays in the box, unseen, under a ring: the width never changes
  busy?: boolean
  style?: ViewStyle
  accessibilityLabel?: string
  accessibilityHint?: string
  // Keeps the button the size of its longest label in every state (10.8): the English keys of what
  // it says now (said) and may say (also); label is then t(said)
  said?: Said
  also?: Said[]
  // Two side by side in a sheet: the label may shrink a little rather than be cut (a long act
  // in a narrow half, or a longer language)
  shrink?: boolean
}

type Look = { bg: string; pressed: string; fg: string; border: string }

// What each kind paints, on, pressed and off
function looks(theme: Theme, kind: ButtonKind, off: boolean): Look {
  const solid = (bg: string, pressed: string, fg: string): Look => ({
    bg,
    pressed,
    fg,
    border: 'transparent'
  })
  if (kind === 'primary') {
    return off
      ? solid(theme.btnPrimaryBgOff, theme.btnPrimaryBgOff, theme.btnPrimaryInkOff)
      : solid(theme.accent, theme.btnPrimaryBgActive, theme.onAccent)
  }
  if (kind === 'quiet') {
    return off
      ? solid('transparent', 'transparent', theme.btnQuietInkOff)
      : solid('transparent', theme.btn2BgActive, theme.btnQuietInk)
  }
  if (kind === 'danger') {
    return off
      ? solid(theme.btnDangerBgOff, theme.btnDangerBgOff, theme.btnDangerInkOff)
      : {
          bg: theme.btnDangerBg,
          pressed: theme.btnDangerBgActive,
          fg: theme.btnDangerInk,
          border: theme.btnDangerLine
        }
  }
  if (kind === 'hangup') {
    return off
      ? solid(theme.btnDangerBgOff, theme.btnDangerBgOff, theme.btnDangerInkOff)
      : solid(theme.btnHangupBg, theme.btnHangupBgActive, theme.btnHangupInk)
  }
  if (kind === 'join' || kind === 'green') {
    return off
      ? solid(theme.btn2BgOff, theme.btn2BgOff, theme.btn2InkOff)
      : solid(theme.btnJoinBg, theme.btnJoinBgActive, theme.btnJoinInk)
  }
  if (kind === 'stage') {
    return off
      ? solid(theme.btnStageBg, theme.btnStageBg, theme.text4)
      : solid(theme.btnStageBg, theme.btnStageBgActive, theme.btnStageInk)
  }
  if (kind === 'ghost') {
    return off
      ? { bg: 'transparent', pressed: 'transparent', fg: theme.text4, border: theme.border }
      : {
          bg: 'transparent',
          pressed: theme.accentSoft,
          fg: theme.accent,
          border: theme.accentBorder
        }
  }
  return off
    ? {
        bg: theme.btn2BgOff,
        pressed: theme.btn2BgOff,
        fg: theme.btn2InkOff,
        border: theme.btn2LineOff
      }
    : { bg: theme.btn2Bg, pressed: theme.btn2BgActive, fg: theme.text, border: theme.btn2Line }
}

// One anatomy per size (mobile.css .btn, .btn--sm, .btn--xl; the desktop's buttons.css): the
// height, the side padding, the radius (a pill on Android), the label's size, the icon's size and
// the fixed gap between the icon and the label
export const BUTTON_SIZES = {
  sm: { height: 36, padding: 12, radius: 10, font: 14, icon: 16, gap: 6 },
  md: { height: 48, padding: 20, radius: 14, font: 16, icon: 20, gap: 8 },
  xl: { height: 56, padding: 26, radius: 16, font: 17, icon: 22, gap: 10 }
} as const

// .btn: 48 high (36 small, 56 xl), 14 radius (10 small, 16 xl; a pill on Android), 16/600 label
// (14, 17); pressed is a fill, never opacity. The icon and the label are one group, centred
// together with the size's gap (the desktop's inline-flex): the box keeps the width of the widest
// state it may show (said / also), and the group of the moment sits in the middle of it. A label
// too long for its box is cut (or shrunk a little with shrink), never drawn past the edge
export function Button({
  label,
  onPress,
  kind = 'default',
  small,
  xl,
  wide,
  icon,
  iconAfter,
  disabled,
  busy,
  style,
  accessibilityLabel,
  accessibilityHint,
  said,
  also,
  shrink
}: Props) {
  const theme = useTheme()
  useDevPress(accessibilityLabel ?? label, disabled || busy ? null : onPress)
  const look = looks(theme, kind, !!disabled)
  const size = BUTTON_SIZES[small ? 'sm' : xl ? 'xl' : 'md']
  const radius = theme.android ? 999 : size.radius
  // The group: the icon(s) and the label, as one row; the hidden states draw the same row
  const group = (value: string) => (
    <View style={[styles.group, { gap: size.gap }]}>
      {icon ? <Icon name={icon} size={size.icon} color={look.fg} /> : null}
      <T
        size={size.font}
        weight={600}
        color={look.fg}
        numberOfLines={1}
        align='center'
        adjustsFontSizeToFit={shrink}
        minimumFontScale={shrink ? 0.78 : undefined}
        style={styles.label}
      >
        {value}
      </T>
      {iconAfter ? <Icon name={iconAfter} size={size.icon} color={look.fg} /> : null}
    </View>
  )
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      hitSlop={small ? 4 : 0}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: size.height,
          paddingHorizontal: shrink ? Math.min(size.padding, 12) : size.padding,
          borderRadius: radius,
          backgroundColor: pressed && !disabled && !busy ? look.pressed : look.bg,
          borderColor: look.border
        },
        wide && styles.wide,
        style
      ]}
    >
      <View
        style={[styles.inner, { opacity: busy ? 0 : 1 }]}
        importantForAccessibility={busy ? 'no-hide-descendants' : 'auto'}
      >
        {said ? (
          <Fit inline languages='current' show={said} also={also} render={group} />
        ) : (
          group(label)
        )}
      </View>
      {busy ? (
        <View style={styles.ring} pointerEvents='none'>
          <ActivityIndicator color={look.fg} />
        </View>
      ) : null}
    </Pressable>
  )
}

// mobile.css .ib: a 40×40 icon button (12 radius; round on Android), hit 44; .on and .acc variants
export function IconButton({
  name,
  onPress,
  label,
  variant,
  color,
  size = 40,
  disabled
}: {
  name: string
  onPress?: () => void
  label: string // what VoiceOver / TalkBack says
  variant?: 'on' | 'accent'
  color?: string
  size?: number
  disabled?: boolean
}) {
  const theme = useTheme()
  useDevPress(label, disabled ? null : onPress)
  const bg =
    variant === 'accent' ? theme.accent : variant === 'on' ? theme.surfaceSelected : 'transparent'
  const fg = disabled
    ? theme.text4
    : (color ??
      (variant === 'accent' ? theme.onAccent : variant === 'on' ? theme.accent : theme.text))
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      hitSlop={size < 44 ? (44 - size) / 2 : 0}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: theme.android ? size / 2 : 12,
        // pressed is a fill (M6·b2): the plain one's tonal, the accent's its pressed accent
        backgroundColor:
          pressed && !disabled
            ? variant === 'accent'
              ? theme.btnPrimaryBgActive
              : variant === 'on'
                ? theme.accentSoft
                : theme.btn2BgActive
            : bg,
        alignItems: 'center',
        justifyContent: 'center'
      })}
    >
      <Icon name={name} color={fg} />
    </Pressable>
  )
}

export function Row({
  children,
  gap = 10,
  style
}: {
  children: ReactNode
  gap?: number
  style?: ViewStyle
}) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
  )
}

// A row of equal buttons (the desktop's .actions--fill): each takes the same width, side by
// side, the way out first and the one that commits last. When their labels don't fit side by side
// (a long act, a longer language) they stack, each as wide as the row, the one that commits on
// top of its way out. The buttons are given without a style of their own: the row sizes them
export function ButtonRow({
  children,
  gap = 8,
  style
}: {
  children: ReactNode
  gap?: number
  style?: ViewStyle
}) {
  const [width, setWidth] = useState(0)
  const [widths, setWidths] = useState<number[]>([])
  const items = flatten(children)
  const natural = widths.slice(0, items.length).reduce((sum, w) => sum + (w || 0), 0)
  const stacked = width > 0 && natural > 0 && natural + gap * (items.length - 1) > width + 0.5
  // Stacked, the one that commits goes on top and the way out (a quiet first button) under it;
  // two equal acts keep their order
  const waysOutFirst = (items[0]?.props as { kind?: string } | undefined)?.kind === 'quiet'
  const ordered = stacked && waysOutFirst ? [...items].reverse() : items
  return (
    <View style={style} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {/* the same buttons at their own width, unseen, on a row wider than any phone (a box no
          wider than its parent would never say it needs more): what each needs side by side */}
      <View
        pointerEvents='none'
        accessibilityElementsHidden
        importantForAccessibility='no-hide-descendants'
        style={[styles.measure, { gap }]}
      >
        {items.map((item, i) => (
          <View
            key={i}
            onLayout={(event) => {
              const w = event.nativeEvent.layout.width
              setWidths((before) => {
                if (before[i] === w) return before
                const next = before.slice()
                next[i] = w
                return next
              })
            }}
          >
            {cloneElement(item as any, { wide: false, style: undefined })}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: stacked ? 'column' : 'row', gap }}>
        {ordered.map((item, i) => (
          <View key={i} style={stacked ? undefined : styles.fill}>
            {item}
          </View>
        ))}
      </View>
    </View>
  )
}

// The row's buttons, out of any fragment they came in (a screen's `actions` is often a <>…</>)
function flatten(children: ReactNode): ReactElement[] {
  const out: ReactElement[] = []
  for (const child of Children.toArray(children)) {
    if (!isValidElement(child)) continue
    if (child.type === Fragment) {
      out.push(...flatten((child.props as { children?: ReactNode }).children))
    } else out.push(child)
  }
  return out
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1,
    minWidth: 0
  },
  group: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1,
    minWidth: 0
  },
  label: { flexShrink: 1 },
  ring: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center'
  },
  wide: { alignSelf: 'stretch' },
  measure: {
    position: 'absolute',
    top: 0,
    start: 0,
    width: 4000,
    height: 0,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'flex-start',
    opacity: 0
  },
  fill: { flex: 1, minWidth: 0 }
})
