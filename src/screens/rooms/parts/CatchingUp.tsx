import { View } from 'react-native'
import { Spinner, Strip, T } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { useSync } from '../../../store/sync'

export function CatchingUp() {
  const theme = useTheme()
  const sync = useSync()
  if (!sync.catching) return null
  const text =
    sync.opening > 0
      ? t('Opening your rooms…')
      : sync.alone
        ? t('Nobody from your rooms is online right now. Capy keeps looking.')
        : !sync.reached
          ? t('Looking for the people in your rooms…')
          : sync.fresh === 1
            ? t('Catching up · 1 new message')
            : sync.fresh > 1
              ? t('Catching up · {count} new messages', { count: sync.fresh })
              : t('Catching up…')
  return (
    <Strip kind='accent' style={{ marginHorizontal: 16, marginTop: 4, marginBottom: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {sync.alone ? null : <Spinner size={16} />}
        <T size={13} weight={600} color={theme.accent} style={{ flex: 1 }}>
          {text}
        </T>
      </View>
    </Strip>
  )
}
