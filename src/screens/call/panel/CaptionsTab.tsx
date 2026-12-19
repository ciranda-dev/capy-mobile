import { ScrollView, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { AiNotice, Switch, T } from '../../../ui'
import { t } from '../../../i18n'
import * as session from '../state/session'
import { nameOf } from '../state/calls'
import { Translated, useAnyTranslated } from '../../../ai/captions'

const { state } = session

export function CaptionsTab({ roomId }: { roomId: string }) {
  const theme = useTheme()
  const on = session.captionsOn()
  const lines = [...state.captions.values()].sort((a, b) => a.at - b.at)
  const translated = useAnyTranslated(lines.map((line) => line.text))
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16, gap: 12 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          padding: 12,
          borderRadius: 14,
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: theme.border
        }}
      >
        <View style={{ flex: 1 }}>
          <T size={16} weight={600}>
            {t('Captions')}
          </T>
          <T size={13} muted>
            {t('Captions follow each sentence, a moment after it’s said')}
          </T>
        </View>
        <Switch
          value={on}
          onValueChange={session.setCaptions}
          label={on ? t('Turn off captions') : t('Turn on captions')}
        />
      </View>
      {on && lines.length > 0 ? (
        <View style={{ gap: 6 }} accessibilityLiveRegion='polite'>
          {lines.map((line) => (
            <T key={line.key} size={15}>
              <T size={15} weight={700}>
                {nameOf(roomId, line.key) + ' '}
              </T>
              <Translated text={line.text} />
            </T>
          ))}
          {translated ? <AiNotice /> : null}
        </View>
      ) : null}
    </ScrollView>
  )
}
