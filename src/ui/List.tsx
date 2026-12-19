import { Children, isValidElement, type ReactNode } from 'react'
import { Pressable, Switch as RNSwitch, View, type ViewStyle } from 'react-native'
import { useTheme } from '../theme/theme'
import { T } from './Text'
import { Icon } from './Icon'
import { useDevPress } from '../dev/press'

// mobile.css .group: an inset-grouped card on iOS (16 margin, 16 radius, a border), full-bleed rows
// on Android (Material lists)
export function Group({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const theme = useTheme()
  const items = Children.toArray(children).filter(isValidElement)
  return (
    <View
      style={[
        theme.ios
          ? {
              marginHorizontal: 16,
              marginTop: 12,
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: theme.border,
              borderRadius: 16,
              overflow: 'hidden'
            }
          : { marginTop: 8 },
        style
      ]}
    >
      {items.map((child, i) => (
        <View
          key={i}
          style={
            i < items.length - 1 ? { borderBottomWidth: 1, borderColor: theme.border } : undefined
          }
        >
          {child}
        </View>
      ))}
    </View>
  )
}

// .gh: the uppercase header over a group
export function GroupHeader({ children, first }: { children: string; first?: boolean }) {
  const theme = useTheme()
  return (
    <T
      size={12}
      weight={600}
      color={theme.text4}
      style={{
        letterSpacing: 1.2,
        textTransform: 'uppercase',
        marginTop: first ? 10 : 20,
        marginHorizontal: 20,
        marginBottom: 2
      }}
      accessibilityRole='header'
    >
      {children}
    </T>
  )
}

type CellProps = {
  title: string
  subtitle?: string
  icon?: string // the 36×36 tile on the start side (.ic)
  left?: ReactNode // or anything else there (an avatar)
  value?: string // .val on the end side
  right?: ReactNode
  chevron?: boolean
  danger?: boolean
  onPress?: () => void
  accessibilityLabel?: string
}

// .cell: 52 high at least, 10/16 padding (14/20 on Android), the title 16/600 and a 13 subtitle
export function Cell({
  title,
  subtitle,
  icon,
  left,
  value,
  right,
  chevron,
  danger,
  onPress,
  accessibilityLabel
}: CellProps) {
  const theme = useTheme()
  useDevPress(title, onPress)
  const body = (pressed: boolean) => (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 52,
        paddingVertical: theme.android ? 14 : 10,
        paddingHorizontal: theme.android ? 20 : 16,
        backgroundColor: pressed ? theme.rowPressed : theme.ios ? theme.surface : 'transparent'
      }}
    >
      {icon ? (
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: theme.android ? 18 : 10,
            backgroundColor: danger ? theme.dangerSoft : theme.surface2,
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Icon name={icon} color={danger ? theme.danger : theme.text2} />
        </View>
      ) : null}
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight={600} color={danger ? theme.danger : theme.text} numberOfLines={2}>
          {title}
        </T>
        {subtitle ? (
          <T size={13} muted style={{ marginTop: 1 }}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {value ? (
        <T size={15} muted>
          {value}
        </T>
      ) : null}
      {right}
      {chevron ? <Icon name='chev-r' size={18} color={theme.text4} /> : null}
    </View>
  )
  if (!onPress) return body(false)
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel ?? [title, subtitle, value].filter(Boolean).join(', ')}
      onPress={onPress}
    >
      {({ pressed }) => body(pressed)}
    </Pressable>
  )
}

// The platform's switch in Capy's colours (.sw: iOS pill, Material 3 on Android)
export function Switch({
  value,
  onValueChange,
  label,
  hint,
  disabled
}: {
  value: boolean
  onValueChange: (value: boolean) => void
  label: string
  hint?: string // what it does, read after the label (a cell's subtitle)
  disabled?: boolean
}) {
  const theme = useTheme()
  // a dev build's flip with no tap: capy://dev/press?label=Switch <its label>
  useDevPress('Switch ' + label, disabled ? null : () => onValueChange(!value))
  return (
    <RNSwitch
      accessibilityLabel={label}
      accessibilityHint={hint}
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      trackColor={{ false: theme.borderMuted, true: theme.accent }}
      thumbColor={theme.android ? (value ? theme.onAccent : theme.text4) : '#ffffff'}
      ios_backgroundColor={theme.borderMuted}
    />
  )
}
