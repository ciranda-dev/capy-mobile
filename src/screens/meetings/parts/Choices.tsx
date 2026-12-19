// A list to pick one thing from, in the platform's bottom sheet (src/ui Sheet: the grabber on
// iOS, the handle on Android): a meeting's length, its zone, how it repeats, an item's owner, your
// answer. The one picked carries a check; a long list (the time zones) has a search field.
import { useMemo, useState } from 'react'
import { FlatList, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../../../theme/theme'
import { Icon, Input, Sheet, T } from '../../../ui'
import { t } from '../../../i18n'

export type Choice = {
  value: string
  label: string
  detail?: string
  danger?: boolean
  left?: React.ReactNode
}

export function ChoiceSheet({
  visible,
  title,
  choices,
  value,
  onPick,
  onClose,
  search
}: {
  visible: boolean
  title?: string
  choices: Choice[]
  value?: string | null
  onPick: (value: string) => void
  onClose: () => void
  search?: boolean
}) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const [query, setQuery] = useState('')
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase()
    if (!words) return choices
    return choices.filter((choice) =>
      (choice.label + ' ' + choice.value).toLowerCase().includes(words)
    )
  }, [choices, query])
  const close = () => {
    setQuery('')
    onClose()
  }
  return (
    <Sheet visible={visible} onClose={close}>
      {title ? (
        <T
          size={13}
          weight={600}
          color={theme.text4}
          style={{
            letterSpacing: 1.2,
            textTransform: 'uppercase',
            marginBottom: 6,
            marginHorizontal: 4
          }}
          accessibilityRole='header'
        >
          {title}
        </T>
      ) : null}
      {search ? (
        <Input
          icon='search'
          value={query}
          onChangeText={setQuery}
          placeholder={t('Search')}
          autoCorrect={false}
          accessibilityLabel={t('Search')}
          style={{ marginBottom: 6 }}
        />
      ) : null}
      <FlatList
        data={shown}
        keyExtractor={(choice) => choice.value}
        keyboardShouldPersistTaps='handled'
        style={{ maxHeight: search ? 420 : undefined }}
        contentContainerStyle={{ paddingBottom: search ? insets.bottom : 0 }}
        initialNumToRender={20}
        renderItem={({ item: choice }) => {
          const on = choice.value === value
          return (
            <Pressable
              accessibilityRole='radio'
              accessibilityState={{ checked: on }}
              accessibilityLabel={[choice.label, choice.detail].filter(Boolean).join(', ')}
              onPress={() => {
                setQuery('')
                onPick(choice.value)
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 52,
                paddingVertical: 10,
                paddingHorizontal: 4,
                backgroundColor: pressed ? theme.rowPressed : 'transparent',
                borderBottomWidth: 1,
                borderColor: theme.border
              })}
            >
              {choice.left}
              <View style={{ flex: 1, minWidth: 0 }}>
                <T
                  weight={600}
                  color={choice.danger ? theme.danger : on ? theme.accent : theme.text}
                  numberOfLines={2}
                >
                  {choice.label}
                </T>
                {choice.detail ? (
                  <T size={13} muted numberOfLines={2}>
                    {choice.detail}
                  </T>
                ) : null}
              </View>
              {on ? <Icon name='check' size={20} color={theme.accent} /> : null}
            </Pressable>
          )
        }}
      />
    </Sheet>
  )
}
