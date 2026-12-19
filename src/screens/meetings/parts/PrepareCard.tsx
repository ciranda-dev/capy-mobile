// "Prepare me" (11.14), the desktop's schedule/prepare.js summary on a phone: before a meeting, a tap
// reads what the room already holds of it (the worker's `get-prepare`: the last time it was held, its
// minutes and decisions, the tasks still open, the messages since) and the notes model on this phone
// writes a short "Since last time" from those facts and nothing else (src/ai prepareSummary). The tap
// is the ask; nothing is written to the room, and nothing runs during a call. The facts themselves
// show in Last time above it; this is the AI's part, marked as the AI's.
import { useState } from 'react'
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import * as bus from '../../../worker/bus'
import { useTheme } from '../../../theme/theme'
import { AiNotice, Button, T } from '../../../ui'
import { t } from '../../../i18n'
import * as ai from '../../../ai'
import { inACall } from '../../../ai/after-call'

type Phase = 'idle' | 'reading' | 'writing' | 'done' | 'nothing' | 'no-model' | 'failed'

const listOf = (value: unknown): any[] => (Array.isArray(value) ? value : [])
const textOf = (value: unknown, max: number) =>
  typeof value === 'string' ? value.slice(0, max) : ''

export function PrepareCard({
  roomId,
  meetingId,
  occurrence
}: {
  roomId: string
  meetingId: string
  occurrence?: string
}) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const [phase, setPhase] = useState<Phase>('idle')
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  async function prepare() {
    setError('')
    setPhase('reading')
    try {
      if (inACall()) throw new Error('Not during a call on this phone')
      const found = await bus.request(
        { type: 'get-prepare', roomId, meetingId, occurrence },
        (message) => message.type === 'prepare' && message.meetingId === meetingId
      )
      const last = found.last && typeof found.last === 'object' ? found.last : null
      const facts = {
        title: textOf(found.title, 200),
        last: last && {
          date: textOf(last.date, 12),
          minutes: last.minutes && typeof last.minutes === 'object' ? last.minutes : null,
          decisions: listOf(last.decisions)
            .map((one) => textOf(one, 300))
            .filter(Boolean)
        },
        tasks: listOf(found.tasks)
          .filter((task) => task && typeof task === 'object')
          .map((task) => ({
            title: textOf(task.title, 300),
            owner: textOf(task.owner, 80),
            due: textOf(task.due, 40)
          })),
        messages: listOf(found.messages)
          .filter((message) => message && typeof message === 'object')
          .map((message) => ({
            name: textOf(message.name, 80),
            at: message.at,
            text: textOf(message.text, 2000)
          }))
      }
      if (!facts.last && facts.tasks.length === 0 && facts.messages.length === 0) {
        setPhase('nothing')
        return
      }
      if (!(await ai.ready('llm'))) {
        setPhase('no-model')
        return
      }
      setPhase('writing')
      const done = await ai.prepareSummary(facts).promise
      setText(textOf(done?.summary, 4000))
      setPhase('done')
    } catch (err: any) {
      setError(String(err?.message || ''))
      setPhase('failed')
    }
  }

  const line =
    phase === 'reading'
      ? t('Reading the room…')
      : phase === 'writing'
        ? t('Writing it on this phone…')
        : phase === 'nothing'
          ? t('Nothing to catch up on yet: no earlier meeting, no open task, no new message.')
          : phase === 'no-model'
            ? t('Download a notes model in Settings → Notes & AI for a short summary.')
            : phase === 'failed'
              ? t(error || 'Something went wrong. Try again.')
              : ''
  return (
    <View
      style={{
        padding: 14,
        borderRadius: 16,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border,
        gap: 8
      }}
      accessibilityLiveRegion='polite'
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T size={15} weight={700} style={{ flex: 1 }} accessibilityRole='header'>
          {t('Since last time')}
        </T>
        <T size={10.5} mono color={theme.accent} style={{ letterSpacing: 1 }}>
          {t('AI · ON THIS PHONE')}
        </T>
      </View>
      {phase === 'done' ? (
        <>
          <T size={14} color={theme.text2} selectable>
            {text}
          </T>
          <AiNotice />
        </>
      ) : line ? (
        <T size={13.5} color={phase === 'failed' ? theme.danger : theme.text3}>
          {line}
        </T>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {phase === 'no-model' ? (
          <Button
            small
            label={t('Notes & AI')}
            onPress={() => navigation.navigate('settings.Notes')}
          />
        ) : phase === 'idle' || phase === 'failed' || phase === 'done' ? (
          <Button
            small
            kind={phase === 'idle' ? 'primary' : 'quiet'}
            icon='ai'
            label={phase === 'idle' ? t('Prepare me') : t('Try again')}
            onPress={prepare}
          />
        ) : null}
      </View>
    </View>
  )
}
