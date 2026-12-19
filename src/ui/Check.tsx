import { Pressable, View } from 'react-native'
import { useTheme } from '../theme/theme'
import { T } from './Text'
import { Icon } from './Icon'
import { useDevPress } from '../dev/press'

export function CheckMark({ on, round }: { on: boolean; round?: boolean }) {
  const theme = useTheme()
  const circle = round ?? theme.ios
  return (
    <View
      style={{
        width: 24,
        height: 24,
        borderRadius: circle ? 12 : 7,
        borderWidth: 2,
        borderColor: on ? theme.accent : theme.borderMuted,
        backgroundColor: on ? theme.accent : 'transparent',
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      {on ? <Icon name='check' size={14} color={theme.onAccent} strokeWidth={2.6} /> : null}
    </View>
  )
}

export function CheckRow({
  label,
  value,
  onChange
}: {
  label: string
  value: boolean
  onChange: (value: boolean) => void
}) {
  useDevPress(label, () => onChange(!value))
  return (
    <Pressable
      accessibilityRole='checkbox'
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      onPress={() => onChange(!value)}
      style={{ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 44 }}
    >
      <CheckMark on={value} round={false} />
      <T size={15} weight={500} style={{ flex: 1 }}>
        {label}
      </T>
    </Pressable>
  )
}
