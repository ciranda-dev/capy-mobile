// One of a few, in a bottom sheet with a check on the one in use: the desktop's <select>s
// (Remind me) as a phone picks them. A pick closes the sheet.
import { Pressable, View } from 'react-native'
import { Icon, Sheet, T } from '../../../ui'
import { useTheme } from '../../../theme/theme'

export function ChoiceSheet({
  visible,
  title,
  options,
  value,
  onPick,
  onClose
}: {
  visible: boolean
  title: string
  options: { value: string; label: string; sub?: string }[]
  value: string
  onPick: (value: string) => void
  onClose: () => void
}) {
  const theme = useTheme()
  return (
    <Sheet visible={visible} onClose={onClose} scroll>
      <T
        size={20}
        weight={700}
        style={{ paddingHorizontal: 4, marginBottom: 8 }}
        accessibilityRole='header'
      >
        {title}
      </T>
      <View accessibilityRole='radiogroup'>
        {options.map((option) => {
          const on = option.value === value
          return (
            <Pressable
              key={option.value}
              accessibilityRole='radio'
              accessibilityState={{ checked: on }}
              accessibilityLabel={[option.label, option.sub].filter(Boolean).join(', ')}
              onPress={() => {
                onPick(option.value)
                onClose()
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 52,
                paddingVertical: 10,
                paddingHorizontal: 12,
                borderRadius: 12,
                backgroundColor: on
                  ? theme.surfaceSelected
                  : pressed
                    ? theme.surface2
                    : 'transparent'
              })}
            >
              <View style={{ flex: 1 }}>
                <T weight={on ? 700 : 500}>{option.label}</T>
                {option.sub ? (
                  <T size={13} muted>
                    {option.sub}
                  </T>
                ) : null}
              </View>
              {on ? <Icon name='check' size={20} color={theme.accent} /> : null}
            </Pressable>
          )
        })}
      </View>
    </Sheet>
  )
}
