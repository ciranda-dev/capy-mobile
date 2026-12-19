// The device flow's pieces (1.0.12): the choice row (a way in that is a button), the stage tile
// (one box in every state of a wait: rings, ok, bad, warn), the status row (an icon, a bold line and a line, kept two lines
// high), the "or" rule, the hero of a Settings page and the "Says it is" box. None of them moves
// when what it says changes (10.8): each keeps its height for its longest text.
import { useEffect, useRef, type ReactNode } from 'react'
import { AccessibilityInfo, Animated, Easing, Pressable, View, type ViewStyle } from 'react-native'
import { useTheme } from '../theme/theme'
import { rtl } from '../i18n'
import { T } from './Text'
import { Icon } from './Icon'
import { useDevPress } from '../dev/press'

// .choice: an icon tile, a title (and a pill after it), a line kept two lines high, a chevron;
// lit (the accent border, the selected surface) when it is the usual way. 76 high at least
export function ChoiceRow({
  icon,
  title,
  line,
  lit,
  pill,
  onPress,
  disabled
}: {
  icon: string
  title: string
  line: string
  lit?: boolean
  pill?: ReactNode
  onPress?: () => void
  disabled?: boolean
}) {
  const theme = useTheme()
  useDevPress(title, disabled ? null : onPress)
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={title}
      accessibilityHint={line}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: 12,
        alignItems: 'center',
        padding: 12,
        minHeight: 76,
        borderRadius: theme.android ? 20 : 14,
        borderWidth: 1,
        borderColor: disabled ? theme.btn2LineOff : lit ? theme.accentBorder : theme.borderStrong,
        backgroundColor: disabled
          ? theme.btn2BgOff
          : pressed
            ? theme.btn2BgActive
            : lit
              ? theme.surfaceSelected
              : theme.surface,
        marginBottom: 10
      })}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: theme.android ? 20 : 12,
          backgroundColor: lit ? theme.accentSoft : theme.surface2,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon
          name={icon}
          size={22}
          color={disabled ? theme.btn2InkOff : lit ? theme.accent : theme.text2}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <T size={16} weight={700} color={disabled ? theme.btn2InkOff : theme.text}>
            {title}
          </T>
          {pill}
        </View>
        <T size={13} muted lineHeight={18} style={{ marginTop: 2, minHeight: 36 }}>
          {line}
        </T>
      </View>
      <Icon name={rtl ? 'chev-l' : 'chev-r'} size={20} color={theme.text4} />
    </Pressable>
  )
}

export type StageKind = 'rings' | 'ok' | 'bad' | 'warn'

// .stage: one box (150 high, 300 tall) in every state of a wait; the rings while it waits, the
// glyph's tone after; a line and a sub line. The line is a status: read out on each change
export function StageTile({
  kind,
  glyph,
  line,
  sub,
  tall,
  children,
  style
}: {
  kind: StageKind
  glyph: string
  line?: string
  sub?: string
  tall?: boolean
  children?: ReactNode // instead of the glyph and its lines (Add this device?'s question)
  style?: ViewStyle
}) {
  const theme = useTheme()
  const tone =
    kind === 'ok'
      ? { bg: theme.successSoft, fg: theme.success }
      : kind === 'bad'
        ? { bg: theme.dangerSoft, fg: theme.danger }
        : kind === 'warn'
          ? { bg: theme.warningSoft, fg: theme.warning }
          : { bg: theme.accentSoft, fg: theme.accent }
  return (
    <View
      style={[
        {
          height: tall ? 300 : 150,
          borderRadius: 16,
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: theme.border,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          marginTop: 6,
          marginBottom: 12,
          overflow: 'hidden'
        },
        style
      ]}
    >
      {children ?? (
        <>
          {kind === 'rings' ? <Rings /> : null}
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              backgroundColor: tone.bg,
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Icon name={glyph} size={26} color={tone.fg} />
          </View>
          {line ? (
            <T
              size={14}
              weight={600}
              align='center'
              style={{ paddingHorizontal: 16 }}
              accessibilityRole='text'
              accessibilityLiveRegion='polite'
            >
              {line}
            </T>
          ) : null}
          {sub ? (
            <T size={12.5} muted align='center' style={{ paddingHorizontal: 16 }}>
              {sub}
            </T>
          ) : null}
        </>
      )}
    </View>
  )
}

// The three rings of a wait, breathing slowly (still when the phone asks for less motion)
function Rings() {
  const theme = useTheme()
  const pulse = useRef(new Animated.Value(0)).current
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null
    let gone = false
    AccessibilityInfo.isReduceMotionEnabled()
      .then((still) => {
        if (still || gone) return
        loop = Animated.loop(
          Animated.timing(pulse, {
            toValue: 1,
            duration: 2400,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true
          })
        )
        loop.start()
      })
      .catch(() => {})
    return () => {
      gone = true
      loop?.stop()
    }
  }, [pulse])
  const sizes = [70, 120, 180]
  return (
    <View
      pointerEvents='none'
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      {sizes.map((size, i) => (
        <Animated.View
          key={size}
          style={{
            position: 'absolute',
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: 1,
            borderColor: theme.accentBorder,
            opacity: pulse.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: [1 - i * 0.35, 0.45 - i * 0.12, 1 - i * 0.35]
            }),
            transform: [
              { scale: pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.06, 1] }) }
            ]
          }}
        />
      ))}
    </View>
  )
}

// .orow: an icon, a bold line and a line, kept two lines high; a rule above it
export function StatusRow({
  icon,
  title,
  line,
  tone,
  first
}: {
  icon: string
  title: string
  line?: string
  tone?: string
  first?: boolean
}) {
  const theme = useTheme()
  return (
    <View
      accessibilityRole='text'
      style={{
        flexDirection: 'row',
        gap: 10,
        alignItems: 'flex-start',
        paddingVertical: 10,
        borderTopWidth: first ? 0 : 1,
        borderColor: theme.border
      }}
    >
      <View style={{ marginTop: 1 }}>
        <Icon name={icon} size={18} color={tone ?? theme.text3} />
      </View>
      <View style={{ flex: 1, minHeight: 36 }}>
        <T size={13} weight={600} color={theme.text2} lineHeight={18}>
          {title}
        </T>
        {line ? (
          <T size={13} muted lineHeight={18}>
            {line}
          </T>
        ) : null}
      </View>
    </View>
  )
}

// .or: a rule, the words, a rule
export function OrRule({ children }: { children: string }) {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginTop: 4,
        marginBottom: 10
      }}
    >
      <View style={{ flex: 1, height: 1, backgroundColor: theme.border }} />
      <T
        size={12}
        weight={600}
        color={theme.text4}
        style={rtl ? undefined : { letterSpacing: 0.96, textTransform: 'uppercase' }}
      >
        {children}
      </T>
      <View style={{ flex: 1, height: 1, backgroundColor: theme.border }} />
    </View>
  )
}

// .hero: a tile, a title and a line, at the top of a Settings page (Devices, Recovery words)
export function Hero({
  icon,
  title,
  line,
  style
}: {
  icon: string
  title: string
  line?: string
  style?: ViewStyle
}) {
  const theme = useTheme()
  return (
    <View
      style={[
        {
          marginTop: 4,
          marginHorizontal: 16,
          paddingVertical: 18,
          paddingHorizontal: 16,
          borderRadius: 18,
          backgroundColor: theme.surfaceRaised,
          borderWidth: 1,
          borderColor: theme.border,
          flexDirection: 'row',
          gap: 14,
          alignItems: 'center'
        },
        style
      ]}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: theme.android ? 24 : 14,
          backgroundColor: theme.accentSoft,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name={icon} size={26} color={theme.accent} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={18} weight={700} accessibilityRole='header'>
          {title}
        </T>
        {line ? (
          <T size={13} muted style={{ marginTop: 2 }}>
            {line}
          </T>
        ) : null}
      </View>
    </View>
  )
}

// .says: "Says it is", the device's icon, its name and platform (a name in any script, isolated)
export function SaysItIs({
  label,
  icon,
  name,
  platform
}: {
  label: string
  icon: string
  name: string
  platform?: string
}) {
  const theme = useTheme()
  return (
    <View
      accessible
      accessibilityLabel={[label, name, platform].filter(Boolean).join(', ')}
      style={{
        flexDirection: 'row',
        gap: 10,
        alignItems: 'center',
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 12,
        backgroundColor: theme.surface2,
        borderWidth: 1,
        borderColor: theme.border
      }}
    >
      <T size={12} weight={600} color={theme.text4}>
        {label}
      </T>
      <View style={{ flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', minWidth: 0 }}>
        <Icon name={icon} size={18} color={theme.text2} />
        <T size={15} weight={700} numberOfLines={1} style={{ flexShrink: 1 }}>
          {name}
        </T>
        {platform ? (
          <T size={15} muted numberOfLines={1}>
            {'· ' + platform}
          </T>
        ) : null}
      </View>
    </View>
  )
}
