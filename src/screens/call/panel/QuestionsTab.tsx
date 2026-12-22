import { useEffect, useState } from 'react'
import { Pressable, ScrollView, TextInput, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { Eyebrow, Icon, IconButton, Switch, T, confirm } from '../../../ui'
import { t, rtl } from '../../../i18n'
import { oneLine } from '../../../lib/polls'
import { limitCount, limitState, maxLengthOf } from '../../../lib/limits'
import * as questions from '../state/questions'
import { callIdOf, who } from '../state/calls'
import { clock } from '../lib/clock'
import { QUESTION, groupsOf, mayAsk, type Question } from '../lib/questions'
import { ActionSheet, type Action } from '../parts/ActionSheet'

export function QuestionsTab({ roomId }: { roomId: string }) {
  const callId = callIdOf(roomId)
  useEffect(() => {
    questions.setWatching(true)
    return () => questions.setWatching(false)
  }, [])
  if (!callId) return null
  return <Questions roomId={roomId} callId={callId} live />
}

export function Questions({
  roomId,
  callId,
  live,
  padding = 0,
  onOpenAt
}: {
  roomId: string
  callId: string
  live?: boolean
  padding?: number
  onOpenAt?: (question: Question) => void
}) {
  const theme = useTheme()
  questions.signal.use()
  useEffect(() => (live ? questions.watch(roomId, callId) : undefined), [live, roomId, callId])
  const [open, setOpen] = useState<Question | null>(null)
  const view = questions.viewOf(callId)
  const moderates = !!view?.moderates
  const list = view?.questions || []
  const groups = groupsOf(list)
  const set = (question: Question, change: Parameters<typeof questions.mark>[3]) => () =>
    questions.mark(roomId, callId, question.id, change)
  const withdraw = (question: Question) => async () => {
    const ok = await confirm({
      title: t('Withdraw your question?'),
      message: t('The room stops seeing it. You can’t bring it back.'),
      action: t('Withdraw'),
      destructive: true
    })
    if (ok) questions.mark(roomId, callId, question.id, { hidden: true })
  }
  const actions: Action[] = !open
    ? []
    : moderates
      ? [
          {
            label: open.answered ? t('Mark as not answered') : t('Mark answered'),
            icon: 'check',
            run: set(open, { answered: !open.answered })
          },
          {
            label: open.pinned ? t('Unpin') : t('Pin to the top'),
            icon: 'pin',
            run: set(open, { pinned: !open.pinned })
          },
          {
            label: open.hidden ? t('Show to the room') : t('Hide from the room'),
            icon: open.hidden ? 'eye' : 'eye-off',
            run: set(open, { hidden: !open.hidden })
          }
        ]
      : [{ label: t('Withdraw'), icon: 'trash', danger: true, run: withdraw(open) }]
  const rows = (items: Question[]) =>
    items.map((question) => (
      <Row
        key={question.id}
        roomId={roomId}
        callId={callId}
        question={question}
        moderates={moderates}
        onMore={() => setOpen(question)}
        onOpenAt={onOpenAt}
      />
    ))
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: padding, paddingBottom: 24, gap: 14 }}
      keyboardShouldPersistTaps='handled'
    >
      {live ? (
        <View>
          <T size={18} weight={700} accessibilityRole='header'>
            {t('Questions')}
          </T>
          <T size={13} muted>
            {t('Upvote the ones you want answered')}
          </T>
        </View>
      ) : null}
      <Composer roomId={roomId} callId={callId} anonymous={!!view?.anonymous} />
      {view && list.length === 0 ? (
        <T size={14} muted>
          {t('No questions yet.')}
        </T>
      ) : null}
      {groups.pinned.length + groups.open.length > 0 ? (
        <View style={{ gap: 8 }}>{rows([...groups.pinned, ...groups.open])}</View>
      ) : null}
      {groups.answered.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Eyebrow color={theme.text3}>{t('ANSWERED')}</Eyebrow>
          {rows(groups.answered)}
        </View>
      ) : null}
      {groups.hidden.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Eyebrow color={theme.text3}>{t('HIDDEN')}</Eyebrow>
          {rows(groups.hidden)}
        </View>
      ) : null}
      <ActionSheet
        visible={!!open}
        onClose={() => setOpen(null)}
        title={open?.text}
        actions={actions}
      />
    </ScrollView>
  )
}

function Row({
  roomId,
  callId,
  question,
  moderates,
  onMore,
  onOpenAt
}: {
  roomId: string
  callId: string
  question: Question
  moderates: boolean
  onMore: () => void
  onOpenAt?: (question: Question) => void
}) {
  const theme = useTheme()
  const person = question.by ? who(roomId, question.by) : null
  const name = person
    ? person.me
      ? t('You')
      : person.name || '#' + person.tag
    : question.mine
      ? t('{name} (you)', { name: t('Anonymous') })
      : t('Anonymous')
  const may = moderates || (question.mine && !question.anon && !question.hidden)
  const votes = question.votes === 1 ? t('1 vote') : t('{count} votes', { count: question.votes })
  const voted = question.voted
  return (
    <Pressable
      accessible={false}
      onLongPress={may ? onMore : undefined}
      style={{
        flexDirection: 'row',
        gap: 12,
        padding: 12,
        borderRadius: 16,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: question.hidden ? theme.borderStrong : theme.border,
        borderStyle: question.hidden ? 'dashed' : 'solid',
        opacity: question.hidden || (question.answered && !question.pinned) ? 0.6 : 1
      }}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityState={{ selected: voted }}
        accessibilityLabel={
          voted ? t('Take back your upvote · {votes}', { votes }) : t('Upvote · {votes}', { votes })
        }
        onPress={() => questions.vote(roomId, callId, question)}
        hitSlop={4}
        style={{
          width: 44,
          minHeight: 52,
          alignSelf: 'flex-start',
          borderRadius: 12,
          borderWidth: 1,
          borderColor: voted ? theme.accent : theme.borderStrong,
          backgroundColor: voted ? theme.accentSoft : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 2
        }}
      >
        <View style={{ transform: [{ rotate: '180deg' }] }}>
          <Icon name='chev-d' size={16} color={voted ? theme.accent : theme.text2} />
        </View>
        <T size={14} mono weight={600} color={voted ? theme.accent : theme.text}>
          {String(question.votes)}
        </T>
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        {question.pinned && !question.hidden ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name='pin' size={12} color={theme.text3} />
            <T size={12} color={theme.text3}>
              {t('Pinned|question')}
            </T>
          </View>
        ) : null}
        <T size={15} style={{ writingDirection: 'auto' } as any}>
          {question.text}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <T size={12} muted>
            {name}
          </T>
          {question.answered && question.answeredMs !== null && onOpenAt ? (
            <Pressable
              accessibilityRole='link'
              accessibilityLabel={t('Answered at {time}, open the transcript there', {
                time: clock(question.answeredMs)
              })}
              onPress={() => onOpenAt(question)}
              hitSlop={8}
            >
              <T size={12} weight={600} color={theme.accent}>
                {t('answered at {time}', { time: clock(question.answeredMs) })}
              </T>
            </Pressable>
          ) : question.answered ? (
            <T size={12} muted>
              {t('answered|question')}
            </T>
          ) : null}
          {question.hidden ? (
            <T size={12} color={theme.warning}>
              {moderates ? t('Hidden from the room') : t('Hidden: only you and the hosts see it')}
            </T>
          ) : null}
        </View>
      </View>
      {may ? (
        <IconButton
          name='morev'
          label={t('Question options')}
          onPress={onMore}
          size={32}
          color={theme.text3}
        />
      ) : null}
    </Pressable>
  )
}

function Composer({
  roomId,
  callId,
  anonymous
}: {
  roomId: string
  callId: string
  anonymous: boolean
}) {
  const theme = useTheme()
  const [text, setText] = useState('')
  const [anon, setAnon] = useState(false)
  const [busy, setBusy] = useState(false)
  const stranded = anon && !anonymous
  const ready = mayAsk(text) && !busy && !stranded
  const count = limitCount(text, QUESTION)
  const go = async () => {
    if (!ready) return
    setBusy(true)
    const error = await questions.ask(roomId, callId, text, anon)
    setBusy(false)
    if (error !== null && error !== t(questions.MAY_LAND)) return
    setText('')
    setAnon(false)
  }
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput
          value={text}
          onChangeText={(value) => setText(oneLine(value))}
          editable={!busy}
          maxLength={maxLengthOf(QUESTION)}
          placeholder={t('Ask a question')}
          placeholderTextColor={theme.text4}
          accessibilityLabel={t('Ask a question')}
          returnKeyType='send'
          onSubmitEditing={go}
          style={{
            flex: 1,
            minHeight: 46,
            paddingHorizontal: 14,
            borderRadius: 23,
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.accentBorder,
            color: theme.text,
            fontFamily: fonts[400],
            fontSize: 16,
            textAlign: 'auto'
          }}
        />
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Ask')}
          accessibilityState={{ disabled: !ready }}
          disabled={!ready}
          onPress={go}
          style={{
            width: 46,
            height: 46,
            borderRadius: 23,
            backgroundColor: theme.accent,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: ready ? 1 : 0.5
          }}
        >
          <View style={rtl ? { transform: [{ scaleX: -1 }] } : undefined}>
            <Icon name='send' color={theme.onAccent} />
          </View>
        </Pressable>
      </View>
      {busy && anon ? (
        <T size={12} muted style={{ marginStart: 14 }}>
          {t('Passing it to a host’s app…')}
        </T>
      ) : null}
      {count ? (
        <T
          size={12}
          mono
          color={limitState(text, QUESTION).over > 0 ? theme.danger : theme.text3}
          style={{ marginStart: 14 }}
        >
          {count}
        </T>
      ) : null}
      {anonymous || anon ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T size={14} weight={600}>
              {t('Ask anonymously')}
            </T>
            {stranded ? (
              <T size={12} color={theme.warning}>
                {t('Anonymous questions need a host or a moderator in the call')}
              </T>
            ) : (
              <T size={12} muted>
                {t('Your name isn’t shown or saved. A host’s app passes it on.')}
              </T>
            )}
          </View>
          <Switch value={anon} onValueChange={setAnon} label={t('Ask anonymously')} />
        </View>
      ) : null}
    </View>
  )
}
