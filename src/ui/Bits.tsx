// The small pieces the mockup reuses: chips, badges, strips, inputs, the step dashes, a spinner,
// the segmented control, the Capy bubble and empty states
import { useState, type ReactNode } from 'react'
import {
  ActivityIndicator,
  Pressable,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle
} from 'react-native'
import { useTheme } from '../theme/theme'
import { fonts } from '../theme/tokens'
import { T } from './Text'
import { Icon } from './Icon'
import { CapyLogo } from './Capy'
import { useDevPress } from '../dev/press'
import { limitCount, limitLine, limitState, maxLengthOf, type Limit } from '../lib/limits'

// .chip, .chip.ok, .chip.warn, .chip.acc, .chip.mono
export function Chip({
  label,
  kind,
  mono,
  icon,
  small,
  onPress
}: {
  label: string
  kind?: 'ok' | 'warn' | 'accent'
  mono?: boolean
  icon?: string
  small?: boolean
  onPress?: () => void
}) {
  const theme = useTheme()
  const look =
    kind === 'ok'
      ? { bg: theme.successSoft, fg: theme.success, border: theme.successBorder }
      : kind === 'warn'
        ? { bg: theme.warningSoft, fg: theme.warning, border: 'transparent' }
        : kind === 'accent'
          ? { bg: theme.accentSoft, fg: theme.accent, border: theme.accentBorder }
          : { bg: theme.surface2, fg: theme.text2, border: theme.border }
  const body = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: small ? 1 : 5,
        paddingHorizontal: small ? 7 : 11,
        borderRadius: 999,
        backgroundColor: look.bg,
        borderWidth: 1,
        borderColor: look.border,
        alignSelf: 'flex-start'
      }}
    >
      {icon ? <Icon name={icon} size={14} color={look.fg} /> : null}
      <T size={small ? 10 : mono ? 12 : 13} weight={600} mono={mono} color={look.fg}>
        {label}
      </T>
    </View>
  )
  if (!onPress) return body
  return (
    <Pressable accessibilityRole='button' accessibilityLabel={label} onPress={onPress}>
      {body}
    </Pressable>
  )
}

// .badge: the unread count (accent) or the call chip (green with the phone)
export function Badge({ count, call }: { count: number | string; call?: boolean }) {
  const theme = useTheme()
  return (
    <View
      style={{
        minWidth: 22,
        height: 22,
        paddingHorizontal: 7,
        borderRadius: 11,
        flexDirection: 'row',
        gap: 4,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: call ? theme.successSoft : theme.accent,
        borderWidth: call ? 1 : 0,
        borderColor: theme.successBorder
      }}
    >
      {call ? <Icon name='phone' size={12} color={theme.success} /> : null}
      <T size={12} weight={700} color={call ? theme.success : theme.onAccent} lineHeight={16}>
        {String(count)}
      </T>
    </View>
  )
}

// .strip: a quiet line of news over a list (warn, ok, accent)
export function Strip({
  children,
  kind,
  icon,
  onClose,
  style
}: {
  children: ReactNode
  kind?: 'warn' | 'ok' | 'accent'
  icon?: string
  onClose?: () => void
  style?: ViewStyle
}) {
  const theme = useTheme()
  const look =
    kind === 'warn'
      ? { bg: theme.warningSoft, fg: theme.warning, border: 'transparent' }
      : kind === 'ok'
        ? { bg: theme.successSoft, fg: theme.success, border: theme.successBorder }
        : kind === 'accent'
          ? { bg: theme.accentSoft, fg: theme.accent, border: theme.accentBorder }
          : { bg: theme.surface2, fg: theme.text2, border: theme.borderStrong }
  return (
    <View
      accessibilityLiveRegion='polite'
      style={[
        {
          marginHorizontal: 12,
          marginBottom: 6,
          paddingVertical: 8,
          paddingHorizontal: 12,
          borderRadius: 12,
          backgroundColor: look.bg,
          borderWidth: 1,
          borderColor: look.border,
          flexDirection: 'row',
          gap: 8,
          alignItems: 'center'
        },
        style
      ]}
    >
      {icon ? <Icon name={icon} size={18} color={look.fg} /> : null}
      <View style={{ flex: 1 }}>
        {typeof children === 'string' ? (
          <T size={13} color={look.fg}>
            {children}
          </T>
        ) : (
          children
        )}
      </View>
      {onClose ? (
        <Pressable accessibilityRole='button' accessibilityLabel='Close' onPress={onClose}>
          <Icon name='x' size={18} color={look.fg} />
        </Pressable>
      ) : null}
    </View>
  )
}

// .input (M6·c): 48 high, 14 radius (8 on Android), one accent line while focused (nothing else
// moves); with a limit (16w), the counter at its end ("52 left" near it, "12 over" in red past it)
// and the reserved hint line under it saying it in words, a polite live region
export function Input({
  icon,
  right,
  mono,
  style,
  limit,
  hint,
  bad,
  ...props
}: TextInputProps & {
  icon?: string
  right?: ReactNode
  mono?: boolean
  style?: ViewStyle
  limit?: Limit
  hint?: string | null // the line under the field (a problem with what was typed)
  bad?: boolean
}) {
  const theme = useTheme()
  const [focused, setFocused] = useState(false)
  const value = typeof props.value === 'string' ? props.value : ''
  const state = limit ? limitState(value, limit) : null
  const over = !!state && state.over > 0
  const count = limit ? limitCount(value, limit) : ''
  const line = over && limit ? limitLine(value, limit) : (hint ?? '')
  const red = over || !!bad
  const field = (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: 48,
          paddingHorizontal: 16,
          borderRadius: theme.android ? 8 : 14,
          backgroundColor: theme.inputBg,
          borderWidth: 1,
          borderColor: red ? theme.dangerStrong : focused ? theme.accent : theme.inputLine
        },
        style
      ]}
    >
      {icon ? <Icon name={icon} size={18} color={theme.text4} /> : null}
      <TextInput
        placeholderTextColor={theme.text4}
        selectionColor={theme.accent}
        maxLength={limit ? maxLengthOf(limit) : undefined}
        accessibilityHint={count || undefined}
        {...props}
        onFocus={(event) => {
          setFocused(true)
          props.onFocus?.(event)
        }}
        onBlur={(event) => {
          setFocused(false)
          props.onBlur?.(event)
        }}
        style={{
          flex: 1,
          fontFamily: mono ? fonts.mono500 : fonts[400],
          fontSize: 16,
          color: theme.text,
          paddingVertical: 12
        }}
      />
      {count ? (
        <T size={12.5} mono color={over ? theme.danger : theme.text4}>
          {count}
        </T>
      ) : null}
      {right}
    </View>
  )
  if (!limit && hint === undefined) return field
  return (
    <View>
      {field}
      {/* the line has its place before it says anything (10.8) */}
      <T
        size={13}
        color={red ? theme.danger : theme.text3}
        accessibilityLiveRegion='polite'
        style={{ minHeight: 18, marginTop: 4, marginHorizontal: 4 }}
      >
        {line}
      </T>
    </View>
  )
}

// .steps: the desktop's four dashes over a quest
export function Steps({ count, done }: { count: number; done: number }) {
  const theme = useTheme()
  return (
    <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`Step ${done} of ${count}`}>
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={{
            width: 22,
            height: 4,
            borderRadius: 2,
            backgroundColor: i < done ? theme.accent : theme.borderMuted
          }}
        />
      ))}
    </View>
  )
}

export function Spinner({ size = 42 }: { size?: number }) {
  const theme = useTheme()
  return <ActivityIndicator size={size > 30 ? 'large' : 'small'} color={theme.accent} />
}

// .seg: the segmented control (iOS) / connected buttons (Android)
export function Segmented({
  options,
  value,
  onChange,
  style
}: {
  options: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
  style?: ViewStyle
}) {
  const theme = useTheme()
  return (
    <View
      accessibilityRole='tablist'
      style={[
        {
          flexDirection: 'row',
          marginHorizontal: 16,
          padding: theme.android ? 0 : 3,
          borderRadius: theme.android ? 999 : 10,
          backgroundColor: theme.android ? 'transparent' : theme.surface2,
          borderWidth: theme.android ? 1 : 0,
          borderColor: theme.borderStrong,
          overflow: 'hidden'
        },
        style
      ]}
    >
      {options.map((option) => (
        <Segment
          key={option.value}
          label={option.label}
          on={option.value === value}
          onPress={() => onChange(option.value)}
        />
      ))}
    </View>
  )
}

function Segment({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const theme = useTheme()
  useDevPress(label, onPress)
  return (
    <Pressable
      accessibilityRole='tab'
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        flex: 1,
        alignItems: 'center',
        paddingVertical: theme.android ? 9 : 6,
        borderRadius: theme.android ? 0 : 8,
        backgroundColor: on
          ? theme.android
            ? theme.surfaceSelected
            : theme.surface
          : 'transparent'
      }}
    >
      <T size={13} weight={600} color={on ? theme.text : theme.text3}>
        {label}
      </T>
    </Pressable>
  )
}

// .capy-say: Capy's speech bubble, the capybara beside it
export function CapySays({ children, style }: { children: string; style?: ViewStyle }) {
  const theme = useTheme()
  return (
    <View
      style={[
        { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginHorizontal: 16 },
        style
      ]}
      accessibilityLiveRegion='polite'
    >
      <CapyLogo size={40} />
      <View
        style={{
          flex: 1,
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: theme.border,
          borderRadius: 14,
          borderTopStartRadius: 4,
          paddingVertical: 9,
          paddingHorizontal: 12
        }}
      >
        <T size={14} color={theme.text2} lineHeight={19}>
          {children}
        </T>
      </View>
    </View>
  )
}

// .empty: the capybara, a bold line and a muted one, centred
export function EmptyState({
  title,
  text,
  children
}: {
  title: string
  text?: string
  children?: ReactNode
}) {
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 36,
        paddingVertical: 20,
        gap: 8
      }}
    >
      <CapyLogo size={84} />
      <T size={18} weight={700} align='center'>
        {title}
      </T>
      {text ? (
        <T size={14.5} muted align='center'>
          {text}
        </T>
      ) : null}
      {children}
    </View>
  )
}

// .dot: online (green), away (amber) or nobody
export function Dot({ kind }: { kind?: 'on' | 'away' }) {
  const theme = useTheme()
  return (
    <View
      style={{
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor:
          kind === 'on' ? theme.success : kind === 'away' ? theme.warning : theme.text4
      }}
    />
  )
}

// .eyebrow: the mono uppercase label over a card
export function Eyebrow({ children, color }: { children: string; color?: string }) {
  const theme = useTheme()
  return (
    <T
      size={10.5}
      mono
      color={color ?? theme.accent}
      lineHeight={14}
      style={{ letterSpacing: 1.05, textTransform: 'uppercase' }}
    >
      {children}
    </T>
  )
}
