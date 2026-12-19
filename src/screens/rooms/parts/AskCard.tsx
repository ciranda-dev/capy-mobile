// Ask (the desktop's Search & ask, chat/ask.js, 8.4) on this phone: a question about the room's
// calls gets an answer written here, from the moments it read. The room worker hands over the room's
// pieces (`get-index-docs`), EmbeddingGemma turns them into vectors kept on this phone (only the new
// and changed ones, src/ai index), and the notes model writes the answer from the nearest, each
// [n] a moment that opens the call's notes there. Never during a call on a phone (the AI worklet
// refuses it while one is on), and nothing downloads here: the models come from Settings → Notes &
// AI with a tap. Google's terms for EmbeddingGemma are accepted first, as on the desktop.
import { useEffect, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { AiNotice, Button, Icon, T, confirm } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import * as bus from '../../../worker/bus'
import * as settings from '../../../store/settings'
import { useMe } from '../../../store/me'
import type { Room } from '../../../store/rooms'
import * as ai from '../../../ai'
import { inACall } from '../../../ai/after-call'
import { clock } from '../../call/lib/clock'

type Answer = {
  question: string
  text: string
  citations: any[]
  state: 'reading' | 'thinking' | 'writing' | 'done' | 'failed'
  error?: string
  noModel?: boolean
}

function today() {
  const date = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

async function acceptGemma() {
  const all = settings.get('modelTerms') || {}
  if (all.gemma === true) return true
  const yes = await confirm({
    title: t('Turn on asking about calls?'),
    message:
      t(
        'Asking about a room’s calls uses EmbeddingGemma, a model by Google that downloads once and runs on this phone. Gemma is provided under and subject to the Gemma Terms of Use found at ai.google.dev/gemma/terms.'
      ) +
      '\n\n' +
      t('Using it means you accept those terms and the Gemma Prohibited Use Policy.'),
    action: t('Accept')
  })
  if (yes) settings.set('modelTerms', { ...all, gemma: true })
  return yes
}

export function AskCard({ room, query }: { room: Room; query: string }) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const { me } = useMe()
  const models = ai.useAi()
  const [answer, setAnswer] = useState<Answer | null>(null)
  const job = useRef<{ cancel: () => void } | null>(null)
  const question = query.trim()
  const ready = models.kinds.embed.downloaded.length > 0 && models.kinds.llm.downloaded.length > 0
  useEffect(() => () => job.current?.cancel(), [])
  // what is on the phone, asked once if nothing said it yet (no download: only the status)
  useEffect(() => {
    if (!ai.snapshot().known && ai.snapshot().available) ai.refresh().catch(() => {})
  }, [])

  async function askIt() {
    if (!me || !question) return
    job.current?.cancel()
    if (!(await acceptGemma())) return
    const current: Answer = { question, text: '', citations: [], state: 'reading' }
    const show = (next: Partial<Answer>) => {
      Object.assign(current, next)
      setAnswer({ ...current })
    }
    show({})
    try {
      if (inACall()) throw new Error('Not during a call on this phone')
      const space = me.key + '/' + room.id
      const { docs } = await bus.request(
        { type: 'get-index-docs', roomId: room.id },
        (message) => message.type === 'index-docs' && message.roomId === room.id,
        { timeout: 60000 }
      )
      const indexing = ai.index(space, Array.isArray(docs) ? docs : [])
      job.current = indexing
      await indexing.promise
      show({ state: 'thinking' })
      const run = ai.askMeetings(space, question, {
        today: today(),
        onDelta: (text) => show({ text: current.text + text, state: 'writing' })
      })
      job.current = run
      const final = await run.promise
      show({
        text: typeof final?.text === 'string' ? final.text : current.text,
        citations: Array.isArray(final?.citations) ? final.citations : [],
        state: 'done'
      })
    } catch (err: any) {
      show({ state: 'failed', error: String(err?.message || ''), noModel: !!err?.noModel })
    } finally {
      job.current = null
    }
  }

  const open = (citation: any) => {
    if (!citation?.callId) return
    navigation.navigate(
      'call.Notes',
      citation.kind === 'minutes'
        ? { roomId: room.id, callId: citation.callId, tab: 'minutes' }
        : {
            roomId: room.id,
            callId: citation.callId,
            tab: 'transcript',
            at: Number(citation.startMs) || 0
          }
    )
  }

  return (
    <View style={{ marginHorizontal: 16, marginTop: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Icon name='ai' size={16} color={theme.accent} />
        <T size={13} color={theme.text2} style={{ flex: 1 }}>
          {ready
            ? t('Search the calls and messages, or press Ask for an answer written on this phone.')
            : t(
                'Ask needs the search model and a notes model on this phone: Settings → Notes & AI.'
              )}
        </T>
        {ready ? (
          <Button
            small
            kind='primary'
            icon='ai'
            label={t('Ask')}
            disabled={!question || answer?.state === 'reading' || answer?.state === 'thinking'}
            onPress={askIt}
          />
        ) : (
          <Button
            small
            label={t('Settings')}
            onPress={() => navigation.navigate('settings.Notes')}
          />
        )}
      </View>
      {answer ? (
        <View
          style={{
            padding: 12,
            borderRadius: 14,
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.border,
            gap: 6
          }}
          accessibilityLiveRegion='polite'
        >
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <T size={10.5} mono weight={700} color={theme.accent} style={{ letterSpacing: 1 }}>
              {t('Answer').toUpperCase()}
            </T>
            <T size={10.5} mono muted style={{ letterSpacing: 1 }}>
              {'· ' + t('AI on this phone')}
            </T>
          </View>
          <T size={13} muted numberOfLines={2}>
            {answer.question}
          </T>
          {answer.state === 'failed' ? (
            <T size={14} color={theme.danger}>
              {t(answer.error || 'Something went wrong. Try again.')}
            </T>
          ) : answer.state === 'reading' ? (
            <T size={14} muted>
              {t('Reading the room’s calls on this phone…')}
            </T>
          ) : answer.state === 'thinking' && !answer.text ? (
            <T size={14} muted>
              {t('Reading the calls…')}
            </T>
          ) : answer.state === 'done' && !answer.text ? (
            <T size={14} muted>
              {t('Nothing in this room’s calls is about that.')}
            </T>
          ) : (
            <T size={14.5} selectable>
              {answer.text}
            </T>
          )}
          {answer.citations.length > 0 ? (
            <View style={{ gap: 4, marginTop: 4 }}>
              <T size={12} weight={700} muted>
                {t('From')}
              </T>
              {answer.citations.map((citation: any) => (
                <Pressable
                  key={String(citation.n) + String(citation.id)}
                  accessibilityRole='button'
                  accessibilityHint={t('Open the notes at this moment')}
                  onPress={() => open(citation)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    gap: 8,
                    paddingVertical: 4,
                    backgroundColor: pressed ? theme.rowPressed : 'transparent'
                  })}
                >
                  <T size={12} mono color={theme.accent}>
                    {'[' + citation.n + ']'}
                  </T>
                  <T size={12.5} muted style={{ flex: 1 }} numberOfLines={2}>
                    {(citation.kind === 'minutes'
                      ? t('Minutes')
                      : t('Transcript at {time}', { time: clock(citation.startMs) })) +
                      ' · ' +
                      String(citation.text || '').slice(0, 160)}
                  </T>
                </Pressable>
              ))}
            </View>
          ) : null}
          <AiNotice />
        </View>
      ) : null}
    </View>
  )
}
