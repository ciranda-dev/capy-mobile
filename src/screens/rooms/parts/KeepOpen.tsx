// While rooms are still coming over from another device of yours, the list says what that needs
// (0.0.3; the 0.0.2 list's item 24): both devices open at the same time. A phone pauses Capy soon
// after it leaves the screen (src/worker/linger.ts gives it the little time iOS or Android allows),
// and there is no server to keep it going meanwhile.
import { View } from 'react-native'
import { Icon, Strip, T } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { rooms, useRevision } from '../../../store/rooms'

export function KeepOpen() {
  const theme = useTheme()
  useRevision()
  const coming = [...rooms.values()].some((room) => room.syncing)
  if (!coming) return null
  return (
    <Strip style={{ marginHorizontal: 16, marginTop: 4, marginBottom: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <Icon name='devices' size={16} color={theme.text2} />
        <T size={13} color={theme.text2} style={{ flex: 1 }}>
          {t('Keep Capy open on both devices until your rooms are here.') +
            ' ' +
            t('A phone pauses Capy soon after it leaves the screen.')}
        </T>
      </View>
    </Strip>
  )
}
