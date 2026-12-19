// The call's Polls (11.16, desktop call/polls.js): the live one (counts live, and who voted what
// unless it hides it; or a deck of cards hidden until everyone voted or anyone reveals, then shown
// with their spread), starting another, and what the ones before left. The live card keeps its
// boxes as votes come in (10.8): bars widen, counts change, nothing moves.
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, TextInput, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { Avatar, Button, Eyebrow, Icon, Segmented, Switch, T } from '../../../ui'
import { t } from '../../../i18n'
import { getRoom } from '../../../store/rooms'
import * as polls from '../state/polls'
import { peopleIn, who, callIdOf } from '../state/calls'
import { clock } from '../lib/clock'
import { textOf } from '../lib/safe'

const PEOPLE_SHOWN = 6

export function PollsTab({ roomId }: { roomId: string }) {
  polls.signal.use()
  const callId = callIdOf(roomId)
  useEffect(() => {
    polls.setWatching(true)
    if (callId) polls.askResults(roomId, callId)
    return () => polls.setWatching(false)
  }, [roomId, callId])
  const live = polls.livePoll(roomId)
  const kept = (polls.resultsOf(callId) || [])
    .map(polls.cleanResult)
    .filter((item): item is polls.PollResult => !!item && (!live || item.id !== live.id))
    .reverse()
  const nameOf = (key: string) => {
    const person = who(roomId, key)
    return person.name || '#' + person.tag
  }
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: 24, gap: 14 }}
      keyboardShouldPersistTaps='handled'
    >
      <View>
        <T size={18} weight={700} accessibilityRole='header'>
          {t('Polls')}
        </T>
        <T size={13} muted>
          {t('Ask the call, estimate together or read consensus')}
        </T>
      </View>
      {live ? <LiveCard roomId={roomId} poll={live} nameOf={nameOf} /> : null}
      {!live || live.done ? <Composer roomId={roomId} again={!!live} /> : null}
      {kept.length > 0 ? (
        <View style={{ gap: 10 }}>
          <Eyebrow>{t('EARLIER IN THIS CALL')}</Eyebrow>
          {kept.map((item) => (
            <ResultCard key={item.id} poll={item} roomId={roomId} />
          ))}
        </View>
      ) : null}
    </ScrollView>
  )
}

function Card({ children, accent }: { children: React.ReactNode; accent?: boolean }) {
  const theme = useTheme()
  return (
    <View
      style={{
        padding: 14,
        borderRadius: 18,
        backgroundColor: accent ? theme.surfaceRaised : theme.surface,
        borderWidth: 1,
        borderColor: accent ? theme.accentBorder : theme.border,
        gap: 10
      }}
    >
      {children}
    </View>
  )
}

function Faces({ roomId, keys }: { roomId: string; keys: string[] }) {
  const theme = useTheme()
  return (
    <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center', minHeight: 22 }}>
      {keys.slice(0, PEOPLE_SHOWN).map((key) => {
        const person = who(roomId, key)
        return (
          <Avatar
            key={key}
            name={person.name || person.tag}
            look={person.look}
            photo={person.photo}
            size={22}
          />
        )
      })}
      {keys.length > PEOPLE_SHOWN ? (
        <T size={12} mono color={theme.text3}>
          {'+' + (keys.length - PEOPLE_SHOWN)}
        </T>
      ) : null}
    </View>
  )
}

function By({ roomId, keyOf }: { roomId: string; keyOf: string }) {
  const person = who(roomId, keyOf)
  return (
    <T size={13} muted>
      {person.me
        ? t('You started it')
        : t('{name} started it', { name: person.name || '#' + person.tag })}
    </T>
  )
}

function LiveCard({
  roomId,
  poll,
  nameOf
}: {
  roomId: string
  poll: polls.LivePoll
  nameOf: (key: string) => string
}) {
  const theme = useTheme()
  const hides = poll.kind !== 'poll'
  const total = Math.max(poll.total, poll.voters)
  const eyebrow = poll.done
    ? hides
      ? t('{kind} · REVEALED', { kind: polls.kindLabel(poll.kind) })
      : t('{kind} · CLOSED', { kind: polls.kindLabel(poll.kind) })
    : t('{kind} · LIVE', { kind: polls.kindLabel(poll.kind) })
  const foot = poll.done
    ? poll.voters === 1
      ? t('1 voted')
      : t('{count} voted', { count: poll.voters })
    : t('{count} of {total} voted', { count: poll.voters, total })
  return (
    <Card accent>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Eyebrow>{eyebrow}</Eyebrow>
        </View>
        {!poll.done ? (
          <Button
            small
            kind='ghost'
            label={hides ? t('Reveal votes') : t('End poll')}
            onPress={() => polls.endPoll(roomId)}
          />
        ) : null}
      </View>
      <T size={17} weight={700}>
        {poll.question}
      </T>
      <By roomId={roomId} keyOf={poll.by} />
      {poll.kind === 'poll' ? (
        <View style={{ gap: 8 }}>
          {poll.options.map((label, i) => {
            const sum = poll.counts.reduce((all, n) => all + n, 0)
            const most = Math.max(1, ...poll.counts)
            const percent = sum ? Math.round((poll.counts[i] / sum) * 100) : 0
            const mine = poll.mine === i
            const faces = poll.votes
              ? poll.votes.filter(([, v]) => v === i).map(([key]) => key)
              : []
            return (
              <View key={i} style={{ gap: 4 }}>
                <Pressable
                  accessibilityRole='button'
                  accessibilityState={{ selected: mine, disabled: poll.done }}
                  accessibilityLabel={t('{option}: {count} ({percent}%)', {
                    option: label,
                    count: poll.counts[i],
                    percent
                  })}
                  disabled={poll.done}
                  onPress={() => polls.votePoll(roomId, i)}
                  style={{
                    minHeight: 44,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: mine ? theme.accent : theme.borderStrong,
                    backgroundColor: theme.surface,
                    overflow: 'hidden',
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 12
                  }}
                >
                  <View
                    style={{
                      position: 'absolute',
                      start: 0,
                      top: 0,
                      bottom: 0,
                      width: `${(poll.counts[i] / most) * 100}%`,
                      backgroundColor: mine ? theme.accentSoft : theme.surface2
                    }}
                  />
                  <T size={15} weight={mine ? 700 : 500} style={{ flex: 1 }}>
                    {label}
                  </T>
                  <T size={13} mono weight={600}>
                    {String(poll.counts[i])}
                  </T>
                </Pressable>
                {poll.votes ? <Faces roomId={roomId} keys={faces} /> : null}
              </View>
            )
          })}
          {poll.anon ? (
            <T size={12} muted>
              {t('Hidden poll: Capy shows and keeps only the counts.')}
            </T>
          ) : null}
        </View>
      ) : (
        <Deck roomId={roomId} poll={poll} nameOf={nameOf} />
      )}
      <T size={12} mono muted>
        {foot}
      </T>
    </Card>
  )
}

// Poker and fist of five: the cards, who has voted, and once revealed the votes with their spread
function Deck({
  roomId,
  poll,
  nameOf
}: {
  roomId: string
  poll: polls.LivePoll
  nameOf: (key: string) => string
}) {
  const theme = useTheme()
  const values = new Map(poll.votes || [])
  const inCall = peopleIn(roomId).map((person) => person.key)
  const keys = [...new Set([...inCall, ...poll.voted])].sort()
  const meaning =
    poll.mine === null
      ? ''
      : (poll.kind === 'fist'
          ? polls.fingers(poll.mine)
          : polls.cardNote(poll.options[poll.mine])) || ''
  return (
    <View style={{ gap: 10 }}>
      <T size={13} muted>
        {poll.kind === 'fist'
          ? t(
              'Show your fingers: 5 fully behind it, 0 I block this. Hidden until everyone voted or anyone reveals.'
            )
          : t('Pick a card. Votes stay hidden until everyone voted or anyone reveals.')}
      </T>
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
        accessibilityLabel={t('Your card')}
      >
        {poll.options.map((label, i) => {
          const mine = poll.mine === i
          const note = poll.kind === 'fist' ? polls.fingers(i) : polls.cardNote(label)
          return (
            <Pressable
              key={i}
              accessibilityRole='button'
              accessibilityState={{ selected: mine, disabled: poll.done }}
              accessibilityLabel={note ? `${label}: ${note}` : label}
              disabled={poll.done}
              onPress={() => polls.votePoll(roomId, i)}
              style={{
                width: 48,
                height: 60,
                borderRadius: 10,
                borderWidth: mine ? 2 : 1,
                borderColor: mine ? theme.accent : theme.borderStrong,
                backgroundColor: mine ? theme.accentSoft : theme.surface,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: poll.done && !mine ? 0.6 : 1
              }}
            >
              <T size={18} mono weight={600}>
                {label}
              </T>
            </Pressable>
          )
        })}
      </View>
      <T size={13} color={theme.text2} style={{ minHeight: 18 }}>
        {meaning}
      </T>
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}
        accessibilityLabel={t('Who has voted')}
      >
        {keys.map((key) => {
          const person = who(roomId, key)
          const voted = poll.voted.includes(key)
          const value = poll.done
            ? values.has(key)
              ? poll.options[values.get(key) as number]
              : voted
                ? '…'
                : '–'
            : voted
              ? '✓'
              : '·'
          return (
            <View
              key={key}
              style={{ alignItems: 'center', gap: 2 }}
              accessible
              accessibilityLabel={
                nameOf(key) +
                ' · ' +
                (poll.done
                  ? values.has(key)
                    ? poll.options[values.get(key) as number]
                    : t('did not vote')
                  : voted
                    ? t('voted')
                    : t('has not voted'))
              }
            >
              <Avatar
                name={person.name || person.tag}
                look={person.look}
                photo={person.photo}
                size={32}
              />
              <T size={12} mono weight={600} color={voted ? theme.text : theme.text4}>
                {value}
              </T>
            </View>
          )
        })}
      </View>
      {/* the stats keep their place from the start, so the reveal moves nothing */}
      <View style={{ minHeight: 54, gap: 2 }}>
        {poll.done ? (
          <>
            <T size={12} mono>
              {polls.spreadText(poll.spread)}
            </T>
            <T size={13} muted>
              {polls.extremesText(poll.spread, nameOf)}
            </T>
            <T size={13} weight={600}>
              {poll.kind === 'fist'
                ? polls.consensusLine(poll.consensus)
                : poll.spread?.agree
                  ? t('Everyone chose the same card.')
                  : ''}
            </T>
          </>
        ) : null}
      </View>
    </View>
  )
}

// What a closed poll left (pollResultCard), here and in the call's notes
export function ResultCard({ poll, roomId }: { poll: polls.PollResult; roomId: string }) {
  const theme = useTheme()
  const nameOf = (key: string) => {
    const person = who(roomId, key)
    return person.name || '#' + person.tag
  }
  const total = poll.tally.reduce((sum, n) => sum + n, 0)
  const most = Math.max(1, ...poll.tally)
  const read =
    poll.kind === 'fist'
      ? polls.consensusLine(poll.consensus)
      : poll.spread?.agree
        ? t('Everyone chose the same card.')
        : ''
  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Eyebrow>{polls.kindLabel(poll.kind)}</Eyebrow>
        <T size={11} mono muted>
          {t('at {time}', { time: clock(poll.momentMs) })}
        </T>
      </View>
      <T size={16} weight={700}>
        {poll.question}
      </T>
      <By roomId={roomId} keyOf={poll.starter} />
      {poll.kind === 'poll' ? (
        <View style={{ gap: 6 }}>
          {poll.options.map((label, i) => (
            <View key={i} style={{ gap: 4 }}>
              <View
                style={{
                  minHeight: 36,
                  borderRadius: 10,
                  backgroundColor: theme.surface2,
                  overflow: 'hidden',
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 10
                }}
              >
                <View
                  style={{
                    position: 'absolute',
                    start: 0,
                    top: 0,
                    bottom: 0,
                    width: `${(poll.tally[i] / most) * 100}%`,
                    backgroundColor: theme.accentSoft
                  }}
                />
                <T size={14} style={{ flex: 1 }}>
                  {label}
                </T>
                <T size={12} mono weight={600}>
                  {String(poll.tally[i])}
                </T>
              </View>
              {!poll.anon ? (
                <Faces
                  roomId={roomId}
                  keys={poll.votes.filter((vote) => vote.v === i).map((vote) => vote.key)}
                />
              ) : null}
            </View>
          ))}
          <T size={12} mono muted>
            {poll.anon
              ? total === 1
                ? t('1 voted · hidden poll')
                : t('{count} voted · hidden poll', { count: total })
              : total === 1
                ? t('1 voted')
                : t('{count} voted', { count: total })}
          </T>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {poll.votes.map((vote) => {
              const person = who(roomId, vote.key)
              return (
                <View
                  key={vote.key}
                  style={{ alignItems: 'center', gap: 2 }}
                  accessible
                  accessibilityLabel={nameOf(vote.key) + ' · ' + poll.options[vote.v]}
                >
                  <Avatar
                    name={person.name || person.tag}
                    look={person.look}
                    photo={person.photo}
                    size={32}
                  />
                  <T size={12} mono weight={600}>
                    {poll.options[vote.v]}
                  </T>
                </View>
              )
            })}
          </View>
          <T size={12} mono>
            {polls.spreadText(poll.spread)}
          </T>
          {polls.extremesText(poll.spread, nameOf) ? (
            <T size={13} muted>
              {polls.extremesText(poll.spread, nameOf)}
            </T>
          ) : null}
          {read ? (
            <T size={13} weight={600}>
              {read}
            </T>
          ) : null}
        </View>
      )}
    </Card>
  )
}

// Starting one (desktop composer): a poll with its options, poker on a task of the room or
// anything, a fist of five
function Composer({ roomId, again }: { roomId: string; again: boolean }) {
  const theme = useTheme()
  const [kind, setKind] = useState<polls.PollKind>('poll')
  const [question, setQuestion] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [anon, setAnon] = useState(false)
  const [ref, setRef] = useState('')
  const tasks = (getRoom(roomId)?.tasks || []).filter(
    (task) => !task.done && !(task as any).deleted
  )
  const filled = options.map((option) => option.trim()).filter(Boolean)
  const ready =
    question.trim().length > 0 &&
    (kind !== 'poll' || (filled.length >= 2 && new Set(filled).size === filled.length))
  const go = () => {
    if (!ready) return
    const fields: Parameters<typeof polls.startPoll>[1] = { kind, question: question.trim(), ref }
    if (kind === 'poll') {
      fields.options = filled
      fields.anon = anon
    }
    polls.startPoll(roomId, fields)
    setQuestion('')
    setOptions(['', ''])
    setRef('')
    setAnon(false)
  }
  const input = {
    placeholderTextColor: theme.text4,
    style: {
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: theme.android ? 8 : 12,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.borderStrong,
      color: theme.text,
      fontFamily: fonts[400],
      fontSize: 15
    }
  }
  return (
    <Card>
      <Eyebrow>{again ? t('START ANOTHER') : t('NEW POLL')}</Eyebrow>
      <Segmented
        style={{ marginHorizontal: 0 }}
        value={kind}
        onChange={(value) => {
          setKind(value as polls.PollKind)
          if (value !== 'poker') setRef('')
        }}
        options={[
          { value: 'poll', label: t('Poll') },
          { value: 'poker', label: t('Poker') },
          { value: 'fist', label: t('Fist') }
        ]}
      />
      <T size={13} weight={600} color={theme.text2}>
        {kind === 'poll'
          ? t('Question')
          : kind === 'poker'
            ? t('What are you estimating?')
            : t('What do you want to read?')}
      </T>
      <TextInput
        {...input}
        value={question}
        onChangeText={(text) => setQuestion(text.slice(0, polls.MAX_QUESTION))}
        maxLength={polls.MAX_QUESTION}
        placeholder={
          kind === 'poll'
            ? t('Ask the call something quick')
            : kind === 'poker'
              ? t('A story, a task or a card')
              : t('Do we ship it?')
        }
        accessibilityLabel={t('Question')}
      />
      {kind === 'poll' ? (
        <View style={{ gap: 8 }}>
          {options.map((value, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                {...input}
                style={[input.style, { flex: 1 }]}
                value={value}
                maxLength={polls.MAX_OPTION}
                onChangeText={(text) => setOptions(options.map((old, j) => (j === i ? text : old)))}
                placeholder={t('Option {number}', { number: i + 1 })}
                accessibilityLabel={t('Option {number}', { number: i + 1 })}
              />
              {options.length > 2 ? (
                <Pressable
                  accessibilityRole='button'
                  accessibilityLabel={t('Remove option {number}', { number: i + 1 })}
                  onPress={() => setOptions(options.filter((_, j) => j !== i))}
                  hitSlop={8}
                  style={{ width: 32, height: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon name='x' size={18} color={theme.text3} />
                </Pressable>
              ) : null}
            </View>
          ))}
          <Button
            small
            kind='ghost'
            icon='plus'
            label={t('Add an option')}
            disabled={options.length >= polls.MAX_OPTIONS}
            onPress={() => setOptions([...options, ''])}
            style={{ alignSelf: 'flex-start' }}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T size={14} weight={600}>
                {t('Hide who voted')}
              </T>
              <T size={12} muted>
                {t('Only the counts are shown and kept.')}
              </T>
            </View>
            <Switch value={anon} onValueChange={setAnon} label={t('Hide who voted')} />
          </View>
        </View>
      ) : null}
      {kind === 'poker' && tasks.length > 0 ? (
        <View style={{ gap: 6 }}>
          <T size={13} weight={600} color={theme.text2}>
            {t('Tasks')}
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {[{ id: '', title: t('Something else') }, ...tasks.slice(0, 12)].map((task) => {
              const value = task.id ? 'task:' + task.id : ''
              const on = ref === value
              return (
                <Pressable
                  key={value || 'none'}
                  accessibilityRole='button'
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    setRef(value)
                    if (value) setQuestion(textOf(task.title, polls.MAX_QUESTION))
                  }}
                  style={{
                    paddingVertical: 6,
                    paddingHorizontal: 10,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: on ? theme.accent : theme.borderStrong,
                    backgroundColor: on ? theme.accentSoft : 'transparent',
                    maxWidth: '100%'
                  }}
                >
                  <T size={13} numberOfLines={1} color={on ? theme.accent : theme.text2}>
                    {task.title}
                  </T>
                </Pressable>
              )
            })}
          </View>
        </View>
      ) : null}
      {kind !== 'poll' ? (
        <T size={12} muted>
          {kind === 'poker'
            ? t(
                'Everyone picks a card; the votes stay hidden until everyone voted or anyone reveals.'
              )
            : t(
                'Everyone shows 0 to 5 fingers at once; the votes stay hidden until everyone voted or anyone reveals.'
              )}
        </T>
      ) : null}
      <Button kind='primary' icon='play' label={t('Start')} disabled={!ready} onPress={go} />
    </Card>
  )
}
