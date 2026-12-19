import { View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { T } from '../../../ui'

export function Typing({ text }: { text: string }) {
  const theme = useTheme()
  return (
    <View
      accessibilityLiveRegion='none'
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, marginStart: 40 }}
    >
      <View
        style={{
          flexDirection: 'row',
          gap: 3,
          paddingVertical: 8,
          paddingHorizontal: 10,
          borderRadius: 14,
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: theme.border
        }}
      >
        {[0, 1, 2].map((i) => (
          <View
            key={i}
            style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.text3 }}
          />
        ))}
      </View>
      <T size={13} color={theme.text3}>
        {text}
      </T>
    </View>
  )
}

export function DayPill({ label }: { label: string }) {
  const theme = useTheme()
  return (
    <View
      accessibilityRole='header'
      style={{
        alignSelf: 'center',
        paddingVertical: 4,
        paddingHorizontal: 12,
        borderRadius: 999,
        backgroundColor: theme.surface2,
        marginVertical: 6
      }}
    >
      <T size={12} weight={600} color={theme.text3}>
        {label}
      </T>
    </View>
  )
}

export function SysLine({ text, color }: { text: string; color?: string }) {
  const theme = useTheme()
  return (
    <T
      size={12}
      color={color ?? theme.text4}
      align='center'
      style={{ marginVertical: 2, alignSelf: 'center' }}
    >
      {text}
    </T>
  )
}

export function Divider({ text, color }: { text: string; color?: string }) {
  const theme = useTheme()
  return (
    <View
      accessibilityRole='text'
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8 }}
    >
      <View style={{ flex: 1, height: 1, backgroundColor: color ?? theme.border }} />
      <T
        size={12}
        weight={color ? 700 : 400}
        color={color ?? theme.text4}
        style={color ? { letterSpacing: 0.6 } : undefined}
      >
        {text}
      </T>
      <View style={{ flex: 1, height: 1, backgroundColor: color ?? theme.border }} />
    </View>
  )
}
