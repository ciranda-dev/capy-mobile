import { useEffect, useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../../theme/theme'
import { fonts } from '../../theme/tokens'
import { AiNotice, Button, Screen, T, TopBar } from '../../ui'
import { useKeyboardLift } from '../../ui/keyboard'
import { t } from '../../i18n'
import { useRoom } from '../../store/rooms'
import { TEXT, measure } from '../../lib/limits'
import { present } from '../../ai/worklet'
import { draftFollowUp } from '../../ai/jobs'
import { inACall } from '../../ai/after-call'
import { sendText } from '../chat/lib/sends'
import { tick } from '../chat/parts/native'
import { hasFacts } from './lib/recapAi'
import { draftOf, factsFor, setDraft } from './state/missed'

export function FollowUp({ route }: { route: { params?: { roomId?: string; callId?: string } } }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const roomId = String(route.params?.roomId || '')
  const callId = String(route.params?.callId || '')
  const room = useRoom(roomId)
  const call = (room?.calls || []).find((one: any) => one?.id === callId)
  const keyboardInset = useKeyboardLift()
  const [text, setText] = useState(() => draftOf(callId))
  const [status, setStatus] = useState('')
  const [writing, setWriting] = useState(false)
  const turn = useRef(0)
  const job = useRef<{ cancel: () => void } | null>(null)

  async function write() {
    if (!call?.recap) return
    const mine = ++turn.current
    const current = () => mine === turn.current
    setWriting(true)
    setStatus(t('Reading the call…'))
    try {
      if (inACall()) throw new Error('Not during a call on this phone')
      const { facts } = await factsFor(roomId, call)
      if (!current()) return
      if (!hasFacts(facts)) return setStatus(t('Nothing was marked in this call'))
      const hasModel = await present('llm')
      if (!current()) return
      if (!hasModel) {
        return setStatus(t('Download a model in Settings → Notes & AI to get a draft.'))
      }
      setStatus(t('Writing it on this phone…'))
      const drafting = draftFollowUp(facts)
      job.current = drafting
      const done = await drafting.promise
      if (!current()) return
      const written = String(done?.text || '').slice(0, TEXT.message.max)
      setDraft(callId, roomId, written)
      setText(written)
      setStatus('')
    } catch (err: any) {
      if (!current()) return
      if (err?.cancelled && !inACall()) return setStatus('')
      const said = String(err?.message || '') || 'Something went wrong. Try again.'
      setStatus(t("Couldn't write the draft: {error}", { error: t(said) }))
    } finally {
      if (current()) setWriting(false)
    }
  }

  const hasRecap = !!call?.recap
  useEffect(() => {
    if (hasRecap && !draftOf(callId)) write()
    return () => {
      turn.current++
      job.current?.cancel()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId, hasRecap])

  const over = measure(text, TEXT.message).over
  const send = () => {
    const message = text.trim()
    if (!message || over > 0 || writing) return
    sendText(roomId, message)
    setDraft(callId, roomId, '')
    tick()
    if (navigation.canGoBack()) navigation.goBack()
  }

  return (
    <Screen>
      <TopBar back={room?.name || ''} title={t('Follow-up')} />
      <KeyboardAvoidingView
        style={{ flex: 1, paddingBottom: keyboardInset }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps='handled'
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: insets.bottom + 20,
            gap: 10
          }}
        >
          <T size={14} color={theme.text2}>
            {t('Edit it, then send it to {room}.', { room: room?.name || '' })}
          </T>
          {status ? (
            <T size={13.5} color={theme.text3} accessibilityLiveRegion='polite'>
              {status}
            </T>
          ) : null}
          <TextInput
            value={text}
            onChangeText={(value) => {
              setDraft(callId, roomId, value)
              setText(value)
            }}
            editable={!writing}
            multiline
            accessibilityLabel={t('Follow-up message')}
            selectionColor={theme.accent}
            style={{
              minHeight: 260,
              textAlignVertical: 'top',
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: theme.android ? 8 : 14,
              borderWidth: 1,
              borderColor: over > 0 ? theme.danger : theme.borderStrong,
              backgroundColor: theme.surface,
              color: theme.text,
              fontFamily: fonts[400],
              fontSize: 16
            }}
          />
          {over > 0 ? (
            <T size={12.5} color={theme.danger}>
              {t('Too long: {count} over the limit', { count: over })}
            </T>
          ) : null}
          <AiNotice />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
            <Button kind='quiet' label={t('Write it again')} disabled={writing} onPress={write} />
            <Button
              kind='primary'
              label={t('Send to the room')}
              disabled={writing || !text.trim() || over > 0}
              onPress={send}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  )
}
