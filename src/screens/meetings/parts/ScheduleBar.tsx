import { I18nManager, Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Fit, Icon, T, TopBar } from '../../../ui'
import { t } from '../../../i18n'

export function ScheduleBar({
  editing,
  subtitle,
  proposing,
  saving,
  canSave,
  close,
  save
}: {
  editing: boolean
  subtitle: string
  proposing: boolean
  saving: boolean
  canSave: boolean
  close: () => void
  save: () => void
}) {
  const theme = useTheme()
  const submitKey = proposing ? (saving ? 'Proposing…' : 'Propose') : saving ? 'Saving…' : 'Save'
  const submitLabel = t(submitKey)
  return (
    <TopBar
      left={
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Cancel')}
          onPress={close}
          hitSlop={8}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
        >
          <View style={{ transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }] }}>
            <Icon name='arrow-l' color={theme.android ? theme.text : theme.accent} />
          </View>
          {theme.ios ? (
            <T size={17} weight={600} color={theme.accent}>
              {t('Cancel')}
            </T>
          ) : null}
        </Pressable>
      }
      title={editing ? t('Edit meeting') : t('Schedule a meeting')}
      subtitle={subtitle}
      actions={
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={submitLabel}
          accessibilityHint={
            proposing && !canSave ? t('Add a title and at least two times') : undefined
          }
          accessibilityState={{ disabled: !canSave || saving }}
          disabled={!canSave || saving}
          onPress={save}
          hitSlop={8}
          style={({ pressed }) => ({
            minHeight: 40,
            paddingHorizontal: 8,
            borderRadius: 10,
            justifyContent: 'center',
            backgroundColor: pressed ? theme.rowPressed : 'transparent'
          })}
        >
          <Fit
            inline
            show={submitKey}
            also={['Save', 'Saving…', 'Propose', 'Proposing…']}
            render={(text) => (
              <T
                size={17}
                weight={700}
                color={!canSave || saving ? theme.btnQuietInkOff : theme.accent}
                numberOfLines={1}
              >
                {text}
              </T>
            )}
          />
        </Pressable>
      }
    />
  )
}
