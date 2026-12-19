import { View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Button, Icon, T } from '../../../ui'
import { downloadFiles } from '../lib/files'
import { sizeOf } from '../lib/words'

export function DownloadCard({
  roomId,
  messageId,
  icon,
  what,
  size,
  length,
  mine
}: {
  roomId: string
  messageId: string
  icon: string
  what: string
  size?: number | null
  length?: string | null
  mine?: boolean
}) {
  const theme = useTheme()
  const line = [length, size ? sizeOf(size) : null].filter(Boolean).join(' · ')
  return (
    <View
      accessibilityRole='summary'
      accessibilityLabel={[what, line].filter(Boolean).join(', ')}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 10,
        minWidth: 280,
        borderRadius: 14,
        backgroundColor: mine ? 'rgba(255,255,255,0.14)' : theme.surface2
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: theme.android ? 20 : 10,
          backgroundColor: mine ? 'rgba(0,0,0,0.12)' : theme.surfaceSelected,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name={icon} size={20} color={mine ? theme.onAccent : theme.text2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14.5} weight={600} numberOfLines={1} color={mine ? theme.onAccent : theme.text}>
          {what}
        </T>
        {line ? (
          <T size={12} mono numberOfLines={1} color={mine ? theme.onAccent : theme.text3}>
            {line}
          </T>
        ) : null}
      </View>
      <Button
        small
        label={t('Download')}
        accessibilityLabel={t('Download') + ', ' + what}
        onPress={() => downloadFiles(roomId, messageId)}
      />
    </View>
  )
}
