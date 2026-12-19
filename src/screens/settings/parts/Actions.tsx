// Android's alert holds three buttons at most, so Android gets a bottom sheet
import { ActionSheetIOS, Platform, Pressable, View } from 'react-native'
import { Sheet, T, useAfterClose } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'

export type Action = { label: string; destructive?: boolean; run: () => void }

export function showIOSActions(title: string | undefined, actions: Action[]) {
  if (Platform.OS !== 'ios') return false
  const destructive = actions.findIndex((action) => action.destructive)
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title,
      options: [...actions.map((action) => action.label), t('Cancel')],
      cancelButtonIndex: actions.length,
      destructiveButtonIndex: destructive >= 0 ? destructive : undefined
    },
    (index) => actions[index]?.run()
  )
  return true
}

export function Actions({
  visible,
  title,
  actions,
  onClose
}: {
  visible: boolean
  title?: string
  actions: Action[]
  onClose: () => void
}) {
  const theme = useTheme()
  const later = useAfterClose(onClose)
  return (
    <Sheet visible={visible} onClose={onClose} onClosed={later.onClosed}>
      {title ? (
        <T size={20} weight={700} style={{ paddingHorizontal: 4, marginBottom: 8 }}>
          {title}
        </T>
      ) : null}
      <View>
        {actions.map((action) => (
          <Pressable
            key={action.label}
            accessibilityRole='button'
            accessibilityLabel={action.label}
            onPress={() => later.after(action.run)}
            style={({ pressed }) => ({
              minHeight: 52,
              justifyContent: 'center',
              paddingHorizontal: 12,
              borderRadius: 12,
              backgroundColor: pressed ? theme.surface2 : 'transparent'
            })}
          >
            <T weight={500} color={action.destructive ? theme.danger : theme.text}>
              {action.label}
            </T>
          </Pressable>
        ))}
      </View>
    </Sheet>
  )
}
