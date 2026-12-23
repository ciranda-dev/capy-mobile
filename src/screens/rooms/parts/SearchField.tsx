import { useRef } from 'react'
import { Pressable, TextInput, type TextInputInstance, type ViewStyle } from 'react-native'
import { Icon } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { t } from '../../../i18n'

export function SearchField({
  value,
  onChange,
  label,
  style
}: {
  value: string
  onChange: (text: string) => void
  label: string
  style?: ViewStyle
}) {
  const theme = useTheme()
  const input = useRef<TextInputInstance>(null)
  return (
    <Pressable
      onPress={() => input.current?.focus()}
      style={{
        marginHorizontal: 16,
        marginTop: 8,
        marginBottom: theme.android ? 8 : 6,
        height: theme.android ? 52 : 40,
        borderRadius: theme.android ? 999 : 12,
        backgroundColor: theme.surface2,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: theme.android ? 16 : 12,
        ...style
      }}
    >
      <Icon name='search' size={18} color={theme.text4} />
      <TextInput
        ref={input}
        value={value}
        onChangeText={onChange}
        placeholder={label}
        placeholderTextColor={theme.text4}
        accessibilityLabel={label}
        autoCorrect={false}
        autoCapitalize='none'
        returnKeyType='search'
        clearButtonMode='while-editing'
        selectionColor={theme.accent}
        style={{
          flex: 1,
          fontFamily: fonts[400],
          fontSize: 16,
          color: theme.text,
          paddingVertical: 0,
          textAlign: 'auto'
        }}
      />
      {value && theme.android ? (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Clear')}
          onPress={() => onChange('')}
        >
          <Icon name='x' size={18} color={theme.text4} />
        </Pressable>
      ) : null}
    </Pressable>
  )
}
