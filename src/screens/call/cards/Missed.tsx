import { useSyncExternalStore } from 'react'
import { Pressable, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../../theme/theme'
import { AiNotice, Button, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { timeOf } from '../../../store/format'
import { present } from '../../../ai/worklet'
import { writeMissed } from '../../../ai/jobs'
import { inACall } from '../../../ai/after-call'
import {
  factsFor,
  questionsFor,
  setMissed,
  stateOf,
  subscribe,
  type MissedState
} from '../state/missed'
import { textOf } from '../lib/safe'
import { hasFacts } from '../lib/recapAi'

export function Missed({
  roomId,
  call,
  onMoment
}: {
  roomId: string
  call: any
  onMoment: (momentMs: number | null) => void
}) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const state = useSyncExternalStore(subscribe, () => stateOf(call.id, roomId))
  const put = (fields: Partial<MissedState>) => setMissed(call.id, roomId, fields)

  async function catchUp() {
    const { phase } = stateOf(call.id, roomId)
    if (phase === 'reading' || phase === 'writing') return
    put({ phase: 'reading', error: '', summary: '', questions: [] })
    try {
      if (inACall()) throw new Error('Not during a call on this phone')
      const { minutes, facts } = await factsFor(roomId, call)
      if (!hasFacts(facts)) return put({ phase: 'nothing' })
      put({ questions: await questionsFor(roomId, call.id, minutes) })
      if (!(await present('llm'))) return put({ phase: 'no-model' })
      put({ phase: 'writing' })
      const done = await writeMissed(facts).promise
      put({ phase: 'done', summary: textOf(done?.summary, 2000) })
    } catch (err: any) {
      if (err?.cancelled && !inACall()) return put({ phase: 'idle' })
      put({ phase: 'failed', error: String(err?.message || '') })
    }
  }

  const { phase } = state
  const line =
    phase === 'reading'
      ? t('Reading the room…')
      : phase === 'writing'
        ? t('Writing it on this phone…')
        : phase === 'nothing'
          ? t('Nothing was marked in this call')
          : phase === 'no-model'
            ? t('Download a notes model in Settings → Notes & AI for a short summary.')
            : phase === 'failed'
              ? t(state.error || 'Something went wrong. Try again.')
              : phase === 'idle'
                ? t('You weren’t in this call. Get a short summary written on this phone.')
                : ''
  return (
    <View
      style={{
        marginTop: 8,
        padding: 12,
        gap: 8,
        borderRadius: 14,
        backgroundColor: theme.accentSoft,
        borderWidth: 1,
        borderColor: theme.accentBorder
      }}
      accessibilityLiveRegion='polite'
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T
          size={14}
          weight={700}
          color={theme.accent}
          style={{ flex: 1 }}
          accessibilityRole='header'
        >
          {t('What you missed')}
        </T>
        <T size={10.5} mono color={theme.text3} style={{ letterSpacing: 1 }}>
          {t('AI · ON THIS PHONE')}
        </T>
      </View>
      {phase === 'done' ? (
        <T size={14.5} selectable>
          {state.summary}
        </T>
      ) : line ? (
        <T size={13.5} color={phase === 'failed' ? theme.danger : theme.text2}>
          {line}
        </T>
      ) : null}
      {state.questions.length > 0 ? (
        <View>
          <T size={12} weight={700} color={theme.text3}>
            {t('Open questions')}
          </T>
          {state.questions.map((question, i) => (
            <Pressable
              key={i}
              accessibilityRole='button'
              accessibilityLabel={
                t('Open question') +
                ': ' +
                question.text +
                (question.momentMs !== null
                  ? ', ' + timeOf(call.startedAt + question.momentMs)
                  : '')
              }
              onPress={() => onMoment(question.momentMs)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: 10,
                minHeight: 40,
                paddingVertical: 9,
                marginHorizontal: -6,
                paddingHorizontal: 6,
                borderRadius: 8,
                backgroundColor: pressed ? theme.rowPressed : 'transparent'
              })}
            >
              <View style={{ paddingTop: 2 }}>
                <Icon name='help' size={16} />
              </View>
              <T size={14} style={{ flex: 1 }} numberOfLines={3}>
                {question.text}
              </T>
              {question.momentMs !== null ? (
                <T size={12} mono muted style={{ paddingTop: 2 }}>
                  {timeOf(call.startedAt + question.momentMs)}
                </T>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}
      {phase === 'done' ? <AiNotice /> : null}
      {phase === 'reading' || phase === 'writing' ? null : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {phase === 'no-model' ? (
            <Button
              small
              label={t('Notes & AI')}
              onPress={() => navigation.navigate('settings.Notes')}
            />
          ) : null}
          <Button
            small
            kind={phase === 'idle' ? 'primary' : 'quiet'}
            icon='ai'
            label={phase === 'idle' ? t('Catch me up') : t('Try again')}
            onPress={catchUp}
          />
        </View>
      )}
    </View>
  )
}
