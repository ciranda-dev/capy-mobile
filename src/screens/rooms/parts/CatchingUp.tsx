// G5 · catching up, when Capy opens and when it comes back from the background (a phone suspends
// Capy when it leaves the front, the worker with it, so nothing arrives meanwhile): what it waits
// for and what came, as the worker and the rooms count it (store/sync.ts), until nothing more
// comes. Opening your rooms → looking for the people in them → catching up, with the new messages
// that came so far; and when nobody of your rooms can be reached, it says so a while and goes.
// Never a time it guessed (0.0.3 item 7: "back after 1 min" read as a wait).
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
