import { View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Icon, Switch, T } from '../../../ui'
import { t } from '../../../i18n'
import { asr } from '../ai'

export function AsrSwitch() {
  const theme = useTheme()
  const here = asr.useHere()
  const on = asr.useTranscribing() && here
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 10,
        paddingHorizontal: theme.ios ? 16 : 20,
        minHeight: 56
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: theme.android ? 18 : 10,
          backgroundColor: theme.surface2,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name='ai' size={18} color={theme.text2} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={16} weight={600}>
          {t('Transcribe my voice')}
        </T>
        <T size={13} muted>
          {here
            ? t('On this phone (Whisper Base, uses battery)')
            : t('Download a model in Settings → Notes & AI')}
        </T>
      </View>
      <Switch
        value={on}
        disabled={!here}
        onValueChange={asr.setTranscribing}
        label={t('Transcribe my voice')}
      />
    </View>
  )
}
