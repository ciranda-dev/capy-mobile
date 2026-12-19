// Times proposed for a meeting, in the room's messages (desktop 1.0.21 find-a-time.md §2, the
// phone's §10): who proposed it, its title, length and zone, then each time in this phone's clock
// (with the organizer's when their zone differs) with Yes · If needed · No, its tally and the faces
// of who answered (a tap lists them: answers are named, as Going / Maybe / Can't are). The worker
// takes an answer for every time at once, so your marks wait on this phone until each time that
// hasn't passed has one, then go; after that every tap changes them at once. The organizer alone
// picks a time, which makes the usual meeting (its card follows in the room); the organizer, the
// owner or an admin may call it off. It never enters the calendar, reminds or rings. The message
// only says which proposal: the card reads the proposal's own signed record, so a message another
// app wrote can't make it say anything else.
import { useEffect, useState } from 'react'
import { Pressable, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../theme/theme'
import { Button, Icon, IconButton, MenuSheet, Strip, T, confirm } from '../../ui'
import { t } from '../../i18n'
import * as ballots from '../../store/ballots'
import { getRoom } from '../../store/rooms'
import { sameChoices } from '../../lib/polls'
import {
  answeredOf,
  answerersOf,
  answersToSend,
  caseOf,
  markedCount,
  marksOf,
  pickOrder,
  tallyOf,
  withMark,
  type Level,
  type Proposal
} from '../../lib/proposals'
import { myKey, nameOf, useMeetings, useNow, whoName } from './state'
import { textOf } from './sane'
import { cityOf, clockLocale, dayName, instantOf, lengthName, myZone, timeOf } from './time'
import { Glyph } from './parts/Glyph'
import { ChoiceSheet } from './parts/Choices'
import { Faces, PeopleSheet, whenOf } from '../chat/parts/PollCard'

// Yes · If needed · No, as the worker's levels (2, 1, 0), in the order the pills show
const PILLS: [Level, () => string][] = [
  [2, () => t('Yes')],
  [1, () => t('If needed')],
  [0, () => t('No')]
]

function slotWhen(at: number) {
  return Number.isFinite(at) ? dayName(at) + ' · ' + timeOf(at) : ''
}

// Its time in the meeting's own zone, when that differs from this phone's: "15:00"
function theirTime(at: number, tz: string) {
  if (!tz || tz === myZone() || !Number.isFinite(at)) return ''
  try {
    const theirs = new Intl.DateTimeFormat(clockLocale(), {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: tz
    }).format(at)
    return theirs === timeOf(at) ? '' : theirs
  } catch {
    return ''
  }
}

export function tallyWords(proposal: Proposal, slot: number) {
  const { yes, ifNeeded, no } = tallyOf(proposal, slot)
  const parts: string[] = []
  if (yes) parts.push(t('{count} yes', { count: yes }))
  if (ifNeeded) parts.push(t('{count} if needed', { count: ifNeeded }))
  if (no) parts.push(t('{count} no', { count: no }))
  return parts.length ? parts.join(' · ') : t('nobody yet')
}

export function instantsOf(proposal: Proposal) {
  return proposal.slots.map((slot) => instantOf(slot.date, slot.time, proposal.tz))
}

export function ProposalCard({
  roomId,
  message
}: {
  roomId: string
  message: { id?: string; from?: string; proposal?: { id?: unknown } }
}) {
  useMeetings()
  ballots.useBallots()
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const now = useNow(30000)
  const id = textOf(message?.proposal?.id, 64)
  const proposal = ballots.proposalById(roomId, id)
  const [draft, setDraft] = useState<(number | null)[] | null>(null)
  const [who, setWho] = useState<number | null>(null)
  const [picking, setPicking] = useState(false)
  const [more, setMore] = useState(false)
  const [note, setNote] = useState('')
  const mine = proposal?.answers.mine ?? null
  // your marks sent and in the room's state: the draft has done its work
  useEffect(() => {
    const sent = draft ? draft.map((mark) => mark ?? 0) : null
    if (sent && mine && sameChoices(mine, sent)) setDraft(null)
  }, [draft, mine])

  const box = {
    marginVertical: 10,
    marginHorizontal: 12,
    paddingTop: 12,
    paddingHorizontal: 14,
    paddingBottom: 14,
    backgroundColor: theme.surfaceRaised,
    borderWidth: 1,
    borderColor: theme.borderStrong,
    borderRadius: 16,
    alignSelf: 'center' as const,
    width: '100%' as const,
    maxWidth: 560
  }
  const organizerKey = proposal?.organizer || textOf(message?.from, 64)
  const organizer = whoName(roomId, organizerKey)
  if (!proposal) {
    const by = t('{name} proposed times for a meeting', { name: organizer })
    return (
      <View
        style={box}
        accessible
        accessibilityLabel={by + ', ' + t('This proposal isn’t here yet.')}
      >
        <ByLine icon='cal' text={by} />
        <T size={14} muted>
          {t('This proposal isn’t here yet.')}
        </T>
      </View>
    )
  }

  const room = getRoom(roomId)
  const me = myKey() || ''
  const organizing = proposal.organizer === me
  const instants = instantsOf(proposal)
  const passed = instants.map((at) => !Number.isFinite(at) || at <= now)
  const state = caseOf(proposal, instants, now)
  const open = state === 'open'
  const locked = !!room && (room.chatMuted || room.banned || room.syncing || room.waiting)
  const sending = ballots.isSending(roomId, 'time/' + proposal.id)
  const refusal = ballots.refusalOf(roomId, 'time/' + proposal.id)
  const marks = marksOf(mine, draft, proposal.slots.length)
  const counted = markedCount(marks, passed)
  const { answered, total } = answeredOf(proposal)
  const closedBy = proposal.answers.closed?.by || ''

  const by =
    state === 'picked'
      ? t('{name} picked a time', { name: organizer })
      : state === 'cancelled'
        ? t('{name} cancelled the proposal', { name: whoName(roomId, closedBy || organizerKey) })
        : t('{name} proposed times for a meeting', { name: organizer })

  const mark = (slot: number, level: Level) => {
    if (!open || locked || passed[slot] || sending) return
    let next = withMark(marks, slot, level)
    // before anything is sent, a mark tapped again comes off; once sent, a time keeps an answer
    if (marks[slot] === level) {
      if (mine) return
      next = marks.map((value, i) => (i === slot ? null : value))
    }
    setDraft(next)
    const answers = answersToSend(next, passed)
    if (answers) {
      ballots.answerTimes(
        roomId,
        proposal.id,
        answers,
        next.map((value) => value ?? 0)
      )
    }
  }

  const pickable = pickOrder(proposal, instants).filter((slot) => !passed[slot])
  const pick = async (slot: number) => {
    const when = slotWhen(instants[slot])
    const ok = await confirm({
      title: t('Pick {when}?', { when }),
      message: t(
        'The meeting is scheduled at this time for everyone in the room, with the title and agenda you proposed. The proposal closes.'
      ),
      action: t('Schedule it')
    })
    if (!ok) return
    setNote('')
    ballots
      .pickTime(roomId, proposal.id, slot)
      .catch((err) => setNote(t('Couldn’t pick: {reason}', { reason: t(err?.message || '') })))
  }
  const cancel = async () => {
    const ok = await confirm({
      title: t('Cancel this proposal?'),
      message: t('Nobody can answer it once it’s cancelled; nothing is scheduled.'),
      action: t('Cancel proposal'),
      cancel: t('Keep it'),
      destructive: true
    })
    if (!ok) return
    setNote('')
    ballots
      .cancelProposal(roomId, proposal.id)
      .catch((err) =>
        setNote(t('Couldn’t cancel the proposal: {reason}', { reason: t(err?.message || '') }))
      )
  }
  const proposeAgain = () =>
    navigation.navigate('meetings.Schedule', {
      roomId,
      propose: '1',
      seed: JSON.stringify({
        title: proposal.title,
        minutes: proposal.minutes,
        template: proposal.template,
        tz: proposal.tz,
        description: proposal.description,
        agenda: proposal.agenda
      })
    })

  const lede =
    state === 'picked' && proposal.picked !== null
      ? t('Scheduled for {when}', { when: slotWhen(instants[proposal.picked]) })
      : state === 'expired'
        ? t('All the proposed times have passed.')
        : state === 'cancelled'
          ? ''
          : t('Mark the times that work for you.')
  const zone =
    proposal.tz === myZone()
      ? t('{city} (yours)', { city: cityOf(proposal.tz) })
      : cityOf(proposal.tz)

  return (
    <View style={[box, state === 'cancelled' ? { backgroundColor: theme.surface } : null]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ flex: 1 }}>
          <ByLine icon={state === 'cancelled' ? 'x' : 'cal'} text={by} />
        </View>
        {proposal.mayCancel ? (
          <IconButton name='more' size={32} label={t('More')} onPress={() => setMore(true)} />
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            backgroundColor: theme.accentSoft,
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Icon name='cal' size={20} color={theme.accent} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T
            weight={800}
            color={state === 'cancelled' ? theme.text3 : theme.text}
            style={state === 'cancelled' ? { textDecorationLine: 'line-through' } : undefined}
          >
            {proposal.title}
          </T>
          <T size={13} muted>
            {lengthName(proposal.minutes) + ' · ' + zone}
          </T>
        </View>
        {state === 'cancelled' ? (
          <View
            style={{
              paddingVertical: 2,
              paddingHorizontal: 9,
              borderRadius: 999,
              backgroundColor: theme.dangerSoft
            }}
          >
            <T size={11} weight={700} color={theme.danger}>
              {t('Cancelled')}
            </T>
          </View>
        ) : null}
      </View>
      {lede ? (
        <T size={14} color={theme.text2} style={{ marginTop: 8 }}>
          {lede}
        </T>
      ) : null}

      <View style={{ marginTop: 10, gap: 12 }}>
        {proposal.slots.map((_, slot) => {
          const when = slotWhen(instants[slot])
          const theirs = theirTime(instants[slot], proposal.tz)
          const picked = proposal.picked === slot
          const faded = state === 'picked' && !picked
          const people = answerersOf(proposal, slot)
          const off = !open || locked || passed[slot]
          return (
            <View key={slot} style={{ gap: 6, opacity: faded || state === 'cancelled' ? 0.55 : 1 }}>
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
              >
                {picked ? <Icon name='check' size={16} color={theme.success} /> : null}
                <T size={14.5} weight={picked ? 800 : 600} mono>
                  {when}
                </T>
                {theirs ? (
                  <T size={13} muted>
                    {t('({time} for {organizer})', {
                      time: theirs,
                      organizer: nameOf(roomId, proposal.organizer)
                    })}
                  </T>
                ) : null}
                {passed[slot] && !picked ? (
                  <T size={13} muted>
                    {t('· passed')}
                  </T>
                ) : null}
              </View>
              {open ? (
                <View
                  accessibilityRole='radiogroup'
                  accessibilityLabel={t('{when}: does it work for you?', { when })}
                  style={{ flexDirection: 'row', gap: 6 }}
                >
                  {PILLS.map(([level, label]) => (
                    <Pill
                      key={level}
                      level={level}
                      label={label()}
                      on={marks[slot] === level}
                      disabled={off || sending}
                      onPress={() => mark(slot, level)}
                    />
                  ))}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T size={12.5} mono muted style={{ flex: 1 }}>
                  {tallyWords(proposal, slot)}
                </T>
                {people.length > 0 ? (
                  <Pressable
                    accessibilityRole='button'
                    accessibilityLabel={t('Who answered {when}: {count}', {
                      when,
                      count: people.length
                    })}
                    onPress={() => setWho(slot)}
                    hitSlop={6}
                  >
                    <Faces roomId={roomId} keys={people.map(([key]) => key)} ink={theme.text3} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          )
        })}
      </View>

      <View style={{ marginTop: 12, gap: 2 }}>
        {open && draft && !answersToSend(draft, passed) ? (
          <T size={13} color={theme.accent}>
            {t('Mark every time to send your answers · {marked} of {open}', {
              marked: counted.marked,
              open: counted.open
            })}
          </T>
        ) : null}
        {state === 'picked' && proposal.answers.closed ? (
          <T size={12.5} muted>
            {t('Picked · {when}', { when: whenOf(proposal.answers.closed.at) })}
          </T>
        ) : null}
        {open || state === 'expired' ? (
          <>
            <T size={12.5} muted>
              {t('{answered} of {total} answered, as far as this phone knows', {
                answered,
                total
              })}
            </T>
            <T size={12.5} muted>
              {organizing
                ? t('You pick the time; the answers help you choose.')
                : t('{name} picks the time; your answers help them choose.', { name: organizer })}
            </T>
          </>
        ) : null}
        {locked && open && room && (room.chatMuted || room.banned) ? (
          <T size={12.5} color={theme.danger}>
            {t('You can’t answer while you’re muted in this room')}
          </T>
        ) : null}
        {refusal ? (
          <T size={12.5} color={theme.danger} accessibilityRole='alert'>
            {t(refusal)}
          </T>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
        {open && proposal.mayPick && pickable.length > 0 ? (
          <Button label={t('Pick a time')} kind='primary' small onPress={() => setPicking(true)} />
        ) : null}
        {state === 'expired' && organizing ? (
          <Button label={t('Propose again')} small onPress={proposeAgain} />
        ) : null}
        {state === 'picked' ? (
          <Button
            label={t('Open the meeting')}
            small
            icon='cal'
            onPress={() =>
              navigation.navigate('meetings.Details', { roomId, meetingId: proposal.id })
            }
          />
        ) : null}
        {open && mine && !locked ? (
          <Button
            label={t('Take back my answers')}
            small
            kind='quiet'
            disabled={sending}
            onPress={() => {
              setDraft(null)
              ballots.answerTimes(roomId, proposal.id, [], [])
            }}
          />
        ) : null}
      </View>
      {note ? (
        <Strip kind='warn' style={{ marginHorizontal: 0, marginTop: 8, marginBottom: 0 }}>
          {note}
        </Strip>
      ) : null}

      <PeopleSheet
        visible={who !== null}
        roomId={roomId}
        title={who !== null ? t('Who answered {when}', { when: slotWhen(instants[who]) }) : ''}
        note={open ? t('Answers that reached this phone') : undefined}
        groups={
          who !== null
            ? PILLS.map(([level, label]) => ({
                label: label(),
                keys: answerersOf(proposal, who)
                  .filter(([, answer]) => answer === level)
                  .map(([key]) => key)
              }))
            : []
        }
        onClose={() => setWho(null)}
      />
      <ChoiceSheet
        visible={picking}
        title={t('Pick a time')}
        choices={pickable.map((slot) => {
          const { yes, ifNeeded } = tallyOf(proposal, slot)
          return {
            value: String(slot),
            label: slotWhen(instants[slot]),
            detail:
              t('{count} yes', { count: yes }) + ' · ' + t('{count} if needed', { count: ifNeeded })
          }
        })}
        onPick={(value) => {
          setPicking(false)
          // the confirm opens once the sheet is gone (ui/present.ts: one sheet at a time)
          pick(Number(value))
        }}
        onClose={() => setPicking(false)}
      />
      <MenuSheet
        visible={more}
        onClose={() => setMore(false)}
        items={[
          {
            icon: 'x',
            label: t('Cancel proposal'),
            hint: t('Nothing is scheduled'),
            danger: true,
            run: cancel
          }
        ]}
      />
    </View>
  )
}

function ByLine({ icon, text }: { icon: string; text: string }) {
  const theme = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
      <Glyph name={icon} size={13} color={theme.text4} />
      <T size={12} faint style={{ flex: 1 }}>
        {text}
      </T>
    </View>
  )
}

// Yes · If needed · No: the meeting's Going / Maybe / Can't looks (green, amber, red)
function Pill({
  level,
  label,
  on,
  disabled,
  onPress
}: {
  level: Level
  label: string
  on: boolean
  disabled: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  const look = !on
    ? {
        bg: 'transparent',
        fg: disabled ? theme.btn2InkOff : theme.text2,
        border: theme.borderStrong
      }
    : level === 2
      ? { bg: theme.successSoft, fg: theme.success, border: theme.successBorder }
      : level === 1
        ? { bg: theme.warningSoft, fg: theme.warning, border: theme.warningSoft }
        : { bg: theme.dangerSoft, fg: theme.danger, border: theme.dangerBorder }
  return (
    <Pressable
      accessibilityRole='radio'
      accessibilityState={{ checked: on, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        minHeight: 44,
        paddingHorizontal: 8,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: look.border,
        backgroundColor: pressed && !on ? theme.rowPressed : look.bg,
        opacity: disabled && !on ? 0.6 : 1
      })}
    >
      <View style={{ opacity: on ? 1 : 0 }}>
        <Icon name='check' size={14} color={look.fg} />
      </View>
      <T size={14} weight={600} color={look.fg} numberOfLines={1}>
        {label}
      </T>
    </Pressable>
  )
}
