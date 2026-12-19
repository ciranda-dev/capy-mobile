// A poll in its author's bubble (desktop 1.0.21 room-polls.md §2, the phone's §10; the call
// poll's rows): POLL · 3 voted · open, the question, an option per row (its bar against the most
// voted, its count, your answer's border), the faces of who voted for it under it (a tap lists
// them: every vote is named), and the foot: one answer or several, how it closes, how many
// haven't voted as far as this phone knows. A tap on an option votes (your own answer again takes
// it back); the counts move once the worker applied it, the row saying it's on its way meanwhile.
// Its author, the room's owner and admins have Close poll, which lists the votes this phone has.
// Muted in the room, nothing votes. A secure room has no polls. The long press is the bubble's.
import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { timeOf } from '../../../store/format'
import { nameOf, type Room } from '../../../store/rooms'
import { getMe } from '../../../store/me'
import * as ballots from '../../../store/ballots'
import {
  barsOf,
  closeCase,
  eyebrowOf,
  nextChoices,
  pollOf,
  type Poll,
  type PollState
} from '../../../lib/polls'
import { dayName } from '../../meetings/time'
import { Avatar, Icon, Sheet, T, confirm } from '../../../ui'
import { who } from '../../call/state/calls'
import { useDevPress } from '../../../dev/press'

const FACES = 6 // faces under an option before +N

export function whenOf(at: number) {
  return t('{day}, {time}', { day: dayName(at), time: timeOf(at) })
}

// Closing a poll (the card's button, the message's actions): asked first, then the close goes with
// the votes that reached this phone
export async function askClosePoll(roomId: string, messageId: string) {
  const ok = await confirm({
    title: t('Close this poll?'),
    message: t(
      'Nobody can vote once it’s closed. The close counts the votes that reached this phone, and every device then counts those. The counts and who voted stay in the room.'
    ),
    action: t('Close poll')
  })
  if (ok) ballots.closePoll(roomId, messageId).catch(() => {})
}

export function PollCard({
  room,
  message,
  mine,
  onLongPress
}: {
  room: Room
  message: any
  mine: boolean // on your own bubble: its ink
  onLongPress: () => void
}) {
  ballots.useBallots()
  const theme = useTheme()
  const poll = pollOf(message)
  const state = ballots.pollState(room.id, message.id)
  const [now, setNow] = useState(Date.now())
  const [voters, setVoters] = useState<number | null>(null)
  // the card turns when its close time passes on this phone's clock (only what it says of it)
  useEffect(() => {
    if (!poll?.closesAt || state?.closed) return
    const wait = poll.closesAt - Date.now()
    if (wait <= 0 || wait > 2 ** 31 - 1) return
    const timer = setTimeout(() => setNow(Date.now()), wait + 200)
    return () => clearTimeout(timer)
  }, [poll?.closesAt, state?.closed])
  if (!poll) return null
  const ink = mine ? theme.onAccent : theme.text
  const quiet = mine ? theme.onAccent : theme.text3
  const open = !state?.closed
  const muted = room.chatMuted || room.banned
  const sending = ballots.isSending(room.id, message.id)
  const refusal = ballots.refusalOf(room.id, message.id)
  // the worker says who may vote: only people in the room when it was posted (1.0.21)
  const late = open && !!state && state.mayVote === false
  const may = open && !!state && !late && !muted && !room.syncing && !room.refused && !room.waiting
  const bars = barsOf(state, poll.options.length)
  const eyebrow = eyebrowOf(state)
  const tap = (index: number) => {
    if (!may || sending || !state) return
    ballots.vote(room.id, message.id, nextChoices(poll.multiple, state.mine, index))
  }

  const eyebrowText = !state
    ? t('POLL')
    : eyebrow.closed
      ? eyebrow.count > 0
        ? t('POLL · {count} voted · closed', { count: eyebrow.count })
        : t('POLL · nobody voted · closed')
      : eyebrow.count > 0
        ? t('POLL · {count} voted · open', { count: eyebrow.count })
        : t('POLL · nobody voted yet')
  return (
    <View style={{ gap: 8, minWidth: 220 }}>
      {/* the bubble isn't one element for a screen reader here (its options are buttons of their
          own): the poll's head reads it and carries the message's actions */}
      <View
        accessible
        accessibilityLabel={t('Poll: {question}', { question: poll.question }) + ', ' + eyebrowText}
        accessibilityHint={t('Message actions')}
        accessibilityActions={[{ name: 'longpress', label: t('Message actions') }]}
        onAccessibilityAction={onLongPress}
        style={{ gap: 8 }}
      >
        <T
          size={10.5}
          mono
          weight={600}
          color={quiet}
          style={{ letterSpacing: 1.05, opacity: mine ? 0.85 : 1 }}
        >
          {eyebrowText}
        </T>
        <T size={17} weight={700} color={ink} style={{ writingDirection: 'auto' } as any}>
          {poll.question}
        </T>
      </View>
      <View style={{ gap: 8 }}>
        {poll.options.map((option, i) => {
          const bar = bars[i]
          const label = bar.mine
            ? t('{option}: {count} ({percent}%), your answer', {
                option,
                count: bar.count,
                percent: bar.percent
              })
            : t('{option}: {count} ({percent}%)', {
                option,
                count: bar.count,
                percent: bar.percent
              })
          const faces = state?.voters[i] || []
          return (
            <View key={i} style={{ gap: 4 }}>
              <Pressable
                accessibilityRole={poll.multiple ? 'checkbox' : 'radio'}
                accessibilityState={{
                  checked: bar.mine,
                  disabled: !may,
                  busy: sending
                }}
                accessibilityLabel={label}
                accessibilityHint={
                  muted && open ? t('You can’t vote while you’re muted in this room') : undefined
                }
                disabled={!may || sending}
                onPress={() => tap(i)}
                onLongPress={onLongPress}
                delayLongPress={350}
                style={({ pressed }) => ({
                  minHeight: 44,
                  borderRadius: 12,
                  borderWidth: bar.mine ? 2 : 1,
                  borderColor: bar.mine
                    ? mine
                      ? theme.onAccent
                      : theme.accent
                    : mine
                      ? 'rgba(255,255,255,0.32)'
                      : theme.borderStrong,
                  backgroundColor: pressed
                    ? mine
                      ? 'rgba(255,255,255,0.18)'
                      : theme.rowPressed
                    : mine
                      ? 'rgba(255,255,255,0.08)'
                      : theme.surfaceRaised,
                  overflow: 'hidden',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingHorizontal: 12,
                  opacity: open && !may && !sending ? 0.7 : 1
                })}
              >
                {/* the bar fills from the start, so from the right in Arabic */}
                <View
                  pointerEvents='none'
                  style={{
                    position: 'absolute',
                    start: 0,
                    top: 0,
                    bottom: 0,
                    width: `${bar.width * 100}%`,
                    backgroundColor: mine
                      ? 'rgba(255,255,255,0.22)'
                      : bar.mine
                        ? theme.accentSoft
                        : theme.surface2
                  }}
                />
                <T
                  size={15}
                  weight={bar.top || bar.mine ? 700 : 500}
                  color={ink}
                  style={{ flex: 1, writingDirection: 'auto' } as any}
                >
                  {option}
                </T>
                {sending && bar.mine ? <ActivityIndicator size='small' color={ink} /> : null}
                <T size={13} mono weight={600} color={ink}>
                  {String(bar.count)}
                </T>
              </Pressable>
              {faces.length > 0 ? (
                <Pressable
                  accessibilityRole='button'
                  accessibilityLabel={t('Who voted for {option}: {count}', {
                    option,
                    count: faces.length
                  })}
                  onPress={() => setVoters(i)}
                  onLongPress={onLongPress}
                  hitSlop={6}
                  style={{ alignSelf: 'flex-start' }}
                >
                  <Faces roomId={room.id} keys={faces} ink={quiet} ring={mine} />
                </Pressable>
              ) : null}
            </View>
          )
        })}
      </View>
      <Foot
        room={room}
        message={message}
        poll={poll}
        state={state}
        now={now}
        mine={mine}
        muted={muted}
      />
      {refusal ? (
        <T size={12.5} color={mine ? theme.onAccent : theme.danger} accessibilityRole='alert'>
          {t(refusal)}
        </T>
      ) : null}
      {state?.mayClose && open ? (
        <ClosePoll mine={mine} onPress={() => askClosePoll(room.id, message.id)} />
      ) : null}
      <PeopleSheet
        visible={voters !== null}
        roomId={room.id}
        title={
          voters !== null ? t('Who voted for {option}', { option: poll.options[voters] ?? '' }) : ''
        }
        note={open ? t('Votes that reached this phone') : t('The votes the close counted')}
        groups={voters !== null ? [{ keys: state?.voters[voters] || [] }] : []}
        onClose={() => setVoters(null)}
      />
    </View>
  )
}

// Close poll, outlined as the option rows are: a quiet button shows only its label until it is
// pressed, which on a phone (no hover) left a bare line of text on the bubble
function ClosePoll({ mine, onPress }: { mine: boolean; onPress: () => void }) {
  const theme = useTheme()
  const label = t('Close poll')
  useDevPress(label, onPress)
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        alignSelf: 'flex-end',
        minHeight: 36,
        justifyContent: 'center',
        paddingHorizontal: 14,
        borderRadius: theme.android ? 999 : 10,
        borderWidth: 1,
        borderColor: mine ? 'rgba(255,255,255,0.32)' : theme.borderStrong,
        backgroundColor: pressed
          ? mine
            ? 'rgba(255,255,255,0.18)'
            : theme.rowPressed
          : mine
            ? 'rgba(255,255,255,0.08)'
            : theme.surfaceRaised
      })}
    >
      <T size={13.5} weight={600} color={mine ? theme.onAccent : theme.text} numberOfLines={1}>
        {label}
      </T>
    </Pressable>
  )
}

function Foot({
  room,
  message,
  poll,
  state,
  now,
  mine,
  muted
}: {
  room: Room
  message: any
  poll: Poll
  state: PollState | null
  now: number
  mine: boolean
  muted: boolean
}) {
  const theme = useTheme()
  const ink = mine ? theme.onAccent : theme.text3
  const author = message.mine ? null : nameOf(room, message.from)
  const me = getMe()?.key || ''
  const lines: string[] = []
  const kind = poll.multiple ? t('Several answers') : t('One answer')
  switch (closeCase(poll, state, Math.max(now, Date.now()))) {
    case 'open':
      lines.push(kind + ' · ' + t('Open until it’s closed'))
      break
    case 'closes':
      lines.push(
        kind +
          ' · ' +
          (author === null
            ? t('Closes when your Capy is next open after {when}', { when: whenOf(poll.closesAt) })
            : t('Closes when {name}’s Capy is next open after {when}', {
                name: author,
                when: whenOf(poll.closesAt)
              }))
      )
      break
    case 'past':
      lines.push(
        kind +
          ' · ' +
          (author === null
            ? t('Past its close time')
            : t(
                'Past its close time: it closes when {name}’s Capy is next open, or when the room’s owner or an admin closes it',
                { name: author }
              ))
      )
      break
    case 'closed': {
      const closed = state!.closed!
      lines.push(
        kind +
          ' · ' +
          (closed.by === me
            ? t('Closed by you · {when}', { when: whenOf(closed.at) })
            : t('Closed by {name} · {when}', {
                name: nameOf(room, closed.by),
                when: whenOf(closed.at)
              }))
      )
      if (closed.yours === false) lines.push(t('Your vote wasn’t counted in the close'))
      break
    }
  }
  if (state && !state.closed) {
    if (state.everyone) lines.push(t('Everyone who can vote has voted, as far as this phone knows'))
    else if (state.missing > 0) {
      lines.push(
        t('{count} haven’t voted yet, as far as this phone knows', { count: state.missing })
      )
    }
  }
  if (muted && !state?.closed) lines.push(t('You can’t vote while you’re muted in this room'))
  else if (state && !state.closed && !state.mayVote) {
    lines.push(t('Only people who were in the room when it was posted can vote'))
  } else if (state?.mine && !state.closed && !muted) {
    lines.push(t('Tap your answer again to take it back'))
  }
  return (
    <View style={{ gap: 2 }}>
      {lines.map((line, i) => (
        <T key={i} size={12} color={ink} style={{ opacity: mine ? 0.85 : 1 }}>
          {line}
        </T>
      ))}
    </View>
  )
}

export function Faces({
  roomId,
  keys,
  ink,
  ring
}: {
  roomId: string
  keys: string[]
  ink: string
  ring?: boolean // on your own bubble: a light ring around each face
}) {
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', minHeight: 22 }}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {keys.slice(0, FACES).map((key, i) => {
        const person = who(roomId, key)
        return (
          <View
            key={key}
            style={{
              marginStart: i === 0 ? 0 : -6,
              borderRadius: 12,
              borderWidth: 1.5,
              borderColor: ring ? 'rgba(255,255,255,0.5)' : 'transparent'
            }}
          >
            <Avatar
              name={person.name || person.tag}
              look={person.look}
              photo={person.photo}
              size={22}
            />
          </View>
        )
      })}
      {keys.length > FACES ? (
        <T size={12} mono color={ink} style={{ marginStart: 6 }}>
          {t('+{count}', { count: keys.length - FACES })}
        </T>
      ) : null}
    </View>
  )
}

// Who voted for an option, or who answered a proposed time (grouped by answer): every vote is
// named, as the poll said before it was sent. The worker gives no time for a vote, so none shows
export function PeopleSheet({
  visible,
  roomId,
  title,
  note,
  groups,
  onClose
}: {
  visible: boolean
  roomId: string
  title: string
  note?: string
  groups: { label?: string; keys: string[] }[]
  onClose: () => void
}) {
  const theme = useTheme()
  return (
    <Sheet visible={visible} onClose={onClose}>
      <T size={17} weight={700} accessibilityRole='header' style={{ marginHorizontal: 4 }}>
        {title}
      </T>
      {note ? (
        <T size={13} muted style={{ marginHorizontal: 4, marginTop: 2, marginBottom: 6 }}>
          {note}
        </T>
      ) : null}
      <ScrollView style={{ maxHeight: 420 }}>
        {groups.map((group, g) => (
          <View key={g}>
            {group.label && group.keys.length > 0 ? (
              <T
                size={12}
                weight={600}
                color={theme.text4}
                accessibilityRole='header'
                style={{
                  letterSpacing: 1.2,
                  textTransform: 'uppercase',
                  marginTop: 12,
                  marginHorizontal: 4
                }}
              >
                {group.label}
              </T>
            ) : null}
            {group.keys.map((key) => {
              const person = who(roomId, key)
              const name = person.name || '#' + person.tag
              return (
                <View
                  key={key}
                  accessible
                  accessibilityLabel={person.me ? t('{name} (you)', { name }) : name}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    minHeight: 48,
                    paddingHorizontal: 4,
                    borderBottomWidth: 1,
                    borderColor: theme.border
                  }}
                >
                  <Avatar
                    name={person.name || person.tag}
                    look={person.look}
                    photo={person.photo}
                    size={24}
                  />
                  <T weight={600} style={{ flex: 1 }} numberOfLines={1}>
                    {person.me ? t('{name} (you)', { name }) : name}
                  </T>
                </View>
              )
            })}
          </View>
        ))}
      </ScrollView>
      <Pressable
        accessibilityRole='button'
        onPress={onClose}
        style={({ pressed }) => ({
          marginTop: 10,
          minHeight: 48,
          borderRadius: 14,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? theme.rowPressed : theme.surface2
        })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name='x' size={16} color={theme.text2} />
          <T weight={600} color={theme.text2}>
            {t('Close')}
          </T>
        </View>
      </Pressable>
    </Sheet>
  )
}
