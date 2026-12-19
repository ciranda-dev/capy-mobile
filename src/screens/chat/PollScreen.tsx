// A new poll in the room (desktop 1.0.21 room-polls.md §10, the composer's + sheet → Poll): Cancel
// · New poll · Send, the honest line first (everyone in the room, now and later, sees who voted for
// what), the question, two to ten options (the first two only emptied, the rest with an ×), one
// answer or several, when it closes, and what an older app shows. The poll is a message of the
// room's list, sealed as any text, so Delete for everyone destroys the key to its question and
// options. Its close time closes nothing by a clock: this phone writes the close the first time
// Capy is open here after it (src/store/ballots.ts). Never in a secure room or a thread. Route:
// chat.Poll { roomId }.
import { useState } from 'react'
import {
  I18nManager,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View
} from 'react-native'
import { useNavigation, useRoute } from '@react-navigation/native'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { useRoom } from '../../store/rooms'
import * as ballots from '../../store/ballots'
import { COUNT, TEXT } from '../../lib/limits'
import {
  CLOSES,
  draftIssues,
  mayAddOption,
  mayRemoveOption,
  newDraft,
  oneLine,
  pollFromDraft,
  type CloseId,
  type Draft
} from '../../lib/polls'
import {
  Button,
  Cell,
  EmptyState,
  Fit,
  Group,
  GroupHeader,
  Icon,
  Input,
  Screen,
  Segmented,
  T,
  TopBar
} from '../../ui'
import { ChoiceSheet } from '../meetings/parts/Choices'
import { useKeyboardLift } from '../../ui/keyboard'
import { tick } from './parts/native'

export function PollScreen() {
  const theme = useTheme()
  const keyboardInset = useKeyboardLift()
  const navigation = useNavigation<any>()
  const roomId = String((useRoute().params as any)?.roomId || '')
  const room = useRoom(roomId)
  const [draft, setDraft] = useState<Draft>(newDraft)
  const [focus, setFocus] = useState<{ index: number; seq: number } | null>(null)
  const [choosing, setChoosing] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const issues = draftIssues(draft)
  const close = () => (navigation.canGoBack() ? navigation.goBack() : null)
  const set = (change: Partial<Draft>) => {
    setError('')
    setDraft((now) => ({ ...now, ...change }))
  }
  const setOption = (index: number, value: string) =>
    setDraft((now) => ({
      ...now,
      options: now.options.map((option, i) => (i === index ? oneLine(value) : option))
    }))
  const focusOn = (index: number) => setFocus((now) => ({ index, seq: (now?.seq || 0) + 1 }))
  const addOption = () => {
    if (!mayAddOption(draft)) return
    setDraft((now) => ({ ...now, options: [...now.options, ''] }))
    focusOn(draft.options.length)
  }
  const removeOption = (index: number) => {
    setDraft((now) => ({ ...now, options: now.options.filter((_, i) => i !== index) }))
    focusOn(index - 1)
  }

  const noPolls = !room || !!room.secure
  const muted = !!room && (room.chatMuted || room.banned)
  const blocked = !!room && (room.syncing || room.refused || room.waiting)
  const ready = issues.ready && !noPolls && !muted && !blocked && !sending

  const send = async () => {
    if (!ready) return
    setSending(true)
    setError('')
    try {
      await ballots.sendPoll(roomId, pollFromDraft(draft, Date.now()))
      tick('medium')
      close()
    } catch (err: any) {
      setSending(false)
      setError(
        t('Couldn’t send the poll: {reason}', {
          reason: t(
            err?.message === 'The worker did not answer'
              ? 'The room did not answer'
              : err?.message || ''
          )
        })
      )
    }
  }

  const sendKey = sending ? 'Sending…' : 'Send'
  const closesLabel = t(CLOSES.find((choice) => choice.id === draft.closes)?.label || '')

  return (
    <Screen>
      <TopBar
        left={
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Cancel')}
            onPress={close}
            hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
          >
            <View style={{ transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }] }}>
              <Icon name='arrow-l' color={theme.android ? theme.text : theme.accent} />
            </View>
            {theme.ios ? (
              <T size={17} weight={600} color={theme.accent}>
                {t('Cancel')}
              </T>
            ) : null}
          </Pressable>
        }
        title={t('New poll')}
        subtitle={room?.name || undefined}
        actions={
          noPolls ? null : (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={t(sendKey)}
              accessibilityHint={
                issues.ready ? undefined : t('Write a question and at least two options')
              }
              accessibilityState={{ disabled: !ready, busy: sending }}
              disabled={!ready}
              onPress={send}
              hitSlop={8}
              style={({ pressed }) => ({
                minHeight: 40,
                paddingHorizontal: 8,
                borderRadius: 10,
                justifyContent: 'center',
                backgroundColor: pressed ? theme.rowPressed : 'transparent'
              })}
            >
              <Fit
                inline
                show={sendKey}
                also={['Send', 'Sending…']}
                render={(text) => (
                  <T
                    size={17}
                    weight={700}
                    color={ready ? theme.accent : theme.btnQuietInkOff}
                    numberOfLines={1}
                  >
                    {text}
                  </T>
                )}
              />
            </Pressable>
          )
        }
      />
      {noPolls ? (
        <View style={{ paddingTop: 32 }}>
          <EmptyState
            title={t('No polls here')}
            text={t('A secure room has no polls, meetings or minutes')}
          />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1, paddingBottom: keyboardInset }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            keyboardShouldPersistTaps='handled'
            contentContainerStyle={{ paddingBottom: 40 }}
          >
            <T size={14} color={theme.text2} style={{ marginHorizontal: 20, marginTop: 8 }}>
              {t('Everyone in the room, now and later, will see who voted for what.')}
            </T>

            <GroupHeader>{t('Question')}</GroupHeader>
            <View style={{ marginHorizontal: 16, marginTop: 6 }}>
              <Input
                value={draft.question}
                onChangeText={(question) => set({ question: oneLine(question) })}
                limit={TEXT.roomPollQuestion}
                placeholder={t('Ask the room something')}
                accessibilityLabel={t('Question')}
                autoFocus
                returnKeyType='next'
                blurOnSubmit={false}
                onSubmitEditing={() => focusOn(0)}
              />
            </View>

            <View
              style={{
                flexDirection: 'row',
                alignItems: 'baseline',
                marginTop: 14,
                marginHorizontal: 20,
                marginBottom: 6
              }}
            >
              <T
                size={12}
                weight={600}
                color={theme.text4}
                accessibilityRole='header'
                style={{ flex: 1, letterSpacing: 1.2, textTransform: 'uppercase' }}
              >
                {t('Options')}
              </T>
              <T size={12} mono color={theme.text4}>
                {t('{count} of {total}', {
                  count: draft.options.length,
                  total: COUNT.roomPollOptionsMax
                })}
              </T>
            </View>
            <View style={{ marginHorizontal: 16, gap: 2 }}>
              {draft.options.map((option, i) => {
                const same = issues.same.includes(i)
                return (
                  <Input
                    key={'option' + i + (focus?.index === i ? '-' + focus.seq : '')}
                    value={option}
                    onChangeText={(value) => {
                      setError('')
                      setOption(i, value)
                    }}
                    limit={TEXT.roomPollOption}
                    placeholder={t('Option {number}', { number: i + 1 })}
                    accessibilityLabel={t('Option {number}', { number: i + 1 })}
                    autoFocus={focus?.index === i}
                    returnKeyType={i === draft.options.length - 1 ? 'done' : 'next'}
                    blurOnSubmit={i === draft.options.length - 1 && !option.trim()}
                    onSubmitEditing={() => {
                      if (i < draft.options.length - 1) focusOn(i + 1)
                      else if (option.trim()) addOption()
                    }}
                    bad={same}
                    hint={same ? t('Two options say the same thing') : null}
                    right={
                      mayRemoveOption(i) ? (
                        <Pressable
                          accessibilityRole='button'
                          accessibilityLabel={t('Remove option {number}', { number: i + 1 })}
                          onPress={() => removeOption(i)}
                          hitSlop={8}
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 16,
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}
                        >
                          <Icon name='x' size={18} color={theme.text3} />
                        </Pressable>
                      ) : undefined
                    }
                  />
                )
              })}
              {mayAddOption(draft) ? (
                <Button
                  label={t('Add an option')}
                  small
                  kind='quiet'
                  icon='plus'
                  style={{ alignSelf: 'flex-start' }}
                  onPress={addOption}
                />
              ) : (
                <T size={13} muted style={{ marginHorizontal: 4 }}>
                  {t('A poll has up to {count} options', { count: COUNT.roomPollOptionsMax })}
                </T>
              )}
            </View>

            <GroupHeader>{t('People can pick')}</GroupHeader>
            <Segmented
              style={{ marginTop: 6 }}
              value={draft.multiple ? 'several' : 'one'}
              onChange={(value) => set({ multiple: value === 'several' })}
              options={[
                { value: 'one', label: t('One answer') },
                { value: 'several', label: t('Several answers') }
              ]}
            />

            <Group>
              <Cell
                title={t('Closes')}
                value={closesLabel}
                chevron
                onPress={() => setChoosing(true)}
                accessibilityLabel={t('Closes') + ', ' + closesLabel}
              />
            </Group>
            <T size={13} muted style={{ marginHorizontal: 20, marginTop: 6 }}>
              {draft.closes === 'never'
                ? t('You, the room’s owner or an admin close it.')
                : t(
                    'Closes when your Capy is next open after that time. The room’s owner and admins can close it any time.'
                  )}
            </T>

            <View
              style={{
                flexDirection: 'row',
                gap: 8,
                marginHorizontal: 20,
                marginTop: 18,
                padding: 12,
                borderRadius: 12,
                backgroundColor: theme.surface2
              }}
            >
              <Icon name='info' size={18} color={theme.text3} />
              <View style={{ flex: 1, gap: 6 }}>
                <T size={13} color={theme.text2}>
                  {t('One vote per member of the room.')}
                </T>
                <T size={13} color={theme.text2}>
                  {t(
                    'People on a Capy before 1.0.21 or a phone before 0.0.11 see the question and its options as a plain message and can’t vote.'
                  )}
                </T>
              </View>
            </View>

            {muted ? (
              <T size={14} color={theme.danger} style={{ marginHorizontal: 20, marginTop: 14 }}>
                {t('You’re muted in this room')}
              </T>
            ) : null}
            {error ? (
              <T
                size={14}
                color={theme.danger}
                style={{ marginHorizontal: 20, marginTop: 14 }}
                accessibilityRole='alert'
              >
                {error}
              </T>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
      <ChoiceSheet
        visible={choosing}
        title={t('Closes')}
        value={draft.closes}
        choices={CLOSES.map((choice) => ({ value: choice.id, label: t(choice.label) }))}
        onPick={(value) => {
          setChoosing(false)
          set({ closes: value as CloseId })
        }}
        onClose={() => setChoosing(false)}
      />
    </Screen>
  )
}
