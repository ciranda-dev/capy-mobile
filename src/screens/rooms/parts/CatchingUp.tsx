import { View } from 'react-native'
import { Spinner, Strip, T } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { useSync } from '../../../store/sync'
import { catchingLine } from '../lib/catchingLine'

export function CatchingUp() {
  const theme = useTheme()
  const sync = useSync()
  if (!sync.catching) return null
  const [line, vars] = catchingLine(sync)
  const text = t(line, vars)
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
