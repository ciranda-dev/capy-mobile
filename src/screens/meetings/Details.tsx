// A meeting's details (the desktop's schedule/detail.js as a page): one occurrence in full, when
// (yours, and its own zone when it differs), how it repeats, the room and who organizes it, your
// answer (Going / Maybe / Can't), Join while its call can be joined, the standup's check-in, the
// description, the agenda with its minutes and owners, who answered what, and "Last time" for a
// repeating one (11.19, no AI), and "Prepare me"'s "Since last time" written on this phone
// (parts/PrepareCard.tsx, 0.0.3). The share button takes
// it to another calendar (.ics through the share sheet) or copies it; its organizer (or the room's
// owner) edits or cancels it from the More button.
import { useEffect, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useNavigation, useRoute } from '@react-navigation/native'
import * as bus from '../../worker/bus'
import { useTheme } from '../../theme/theme'
import {
  Avatar,
  Button,
  Chip,
  Eyebrow,
  Group,
  GroupHeader,
  IconButton,
  Screen,
  Spinner,
  Strip,
  T,
  TopBar,
  confirm
} from '../../ui'
import { t } from '../../i18n'
import type { Answer, Item } from './sane'
import {
  agendaMinutes,
  answersOf,
  askCheckins,
  callOf,
  fetchRange,
  findItem,
  isLoaded,
  isOn,
  joinable,
  lockedOut,
  meetingOf,
  nameOf,
  nextOfMeeting,
  person,
  repeats,
  roomName,
  useMeetings,
  useNow,
  whoName
} from './state'
import {
  DAY,
  dayName,
  dayOfDate,
  lengthName,
  relative,
  repeatLabel,
  timeRange,
  zoneNote
} from './time'
import { afterSheet, cancelMeeting, joinMeeting, openNotes } from './actions'
import { isFilled, mineOf, offers, progress, summary } from './checkin-state'
import { Rsvp } from './parts/Rsvp'
import { ChoiceSheet, type Choice } from './parts/Choices'
import { Glyph } from './parts/Glyph'
import { LastTime } from './parts/LastTime'
import { PrepareCard } from './parts/PrepareCard'
import { CalendarSheet } from './parts/CalendarSheet'
import { useBackLabel } from './parts/back'
import * as ballots from '../../store/ballots'

type Params = { roomId: string; meetingId: string; occurrence?: string }

// The occurrence asked for: from what's coming up, else asked for around its date (one that
// ended, or one far off); no occurrence named, the meeting's next one
function useItem({ roomId, meetingId, occurrence }: Params) {
  const listed = occurrence
    ? findItem(roomId, meetingId, occurrence)
    : nextOfMeeting(roomId, meetingId)
  const [fetched, setFetched] = useState<Item | null | undefined>(undefined)
  useEffect(() => {
    if (listed || !occurrence || !/^\d{4}-\d{2}-\d{2}$/.test(occurrence)) return
    let live = true
    const day = dayOfDate(occurrence)
    fetchRange(day - 2 * DAY, day + 3 * DAY)
      .then((items) => {
        if (!live) return
        const found = items.find(
          (item) =>
            item.roomId === roomId && item.meetingId === meetingId && item.occurrence === occurrence
        )
        setFetched(found ?? null)
      })
      .catch(() => live && setFetched(null))
    return () => {
      live = false
    }
  }, [listed, roomId, meetingId, occurrence])
  // no occurrence named and none coming up: there's nothing to show
  if (!listed && !occurrence && isLoaded()) return null
  return listed ?? fetched
}

export function Details() {
  useMeetings()
  ballots.useBallots()
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const params = (useRoute().params || {}) as Params
  const { roomId, meetingId } = params
  const now = useNow(20000)
  const back = useBackLabel()
  const item = useItem(params)
  const meeting = meetingOf(roomId, meetingId)
  const [sharing, setSharing] = useState(false)
  const [managing, setManaging] = useState(false)
  const [note, setNote] = useState<{ text: string; kind?: 'warn' | 'ok' } | null>(null)

  useEffect(() => {
    bus.send({ type: 'get-meetings', roomId })
    askCheckins(roomId)
  }, [roomId])
  useEffect(() => {
    if (!note) return
    const timer = setTimeout(() => setNote(null), 4000)
    return () => clearTimeout(timer)
  }, [note])

  const top = (
    <TopBar
      back={back}
      actions={
        item ? (
          <>
            <IconButton
              name='share'
              label={t('Add to calendar')}
              onPress={() => setSharing(true)}
            />
            {item.canEdit || meeting?.canEdit ? (
              <IconButton name='more' label={t('More')} onPress={() => setManaging(true)} />
            ) : null}
          </>
        ) : undefined
      }
    />
  )

  if (!item) {
    return (
      <Screen>
        {top}
        <View style={{ alignItems: 'center', gap: 12, paddingTop: 48, paddingHorizontal: 24 }}>
          {item === undefined ? (
            <>
              <Spinner size={24} />
              <T muted>{t('Looking…')}</T>
            </>
          ) : (
            <T muted align='center'>
              {t("This part couldn't be shown.")}
            </T>
          )}
        </View>
      </Screen>
    )
  }

  const on = isOn(item, now)
  const ended = !item.callId && item.end <= now
  const locked = lockedOut(item.roomId)
  const answers = answersOf(item)
  const total = agendaMinutes(item.agenda)
  const eyebrow = on
    ? t('ON NOW')
    : item.cancelled
      ? t('CANCELLED')
      : relative(item, now).toUpperCase()
  const zone = zoneNote(item)
  const repeating = meeting && repeats(meeting)
  const standup = offers(item)
  const mine = standup ? mineOf(item.roomId, item.meetingId, item.occurrence) : null
  const found = standup ? progress(item.roomId, item.meetingId, item.occurrence) : null
  const call = ended ? callOf(item) : null

  const manageChoices: Choice[] = [{ value: 'edit', label: t('Edit') }]
  if (!item.cancelled) {
    if (repeating) manageChoices.push({ value: 'one', label: t('Cancel this one'), danger: true })
    manageChoices.push({
      value: 'all',
      label: repeating ? t('Cancel every one') : t('Cancel meeting'),
      danger: true
    })
  }
  const manage = async (value: string) => {
    setManaging(false)
    if (value === 'edit') {
      navigation.navigate('meetings.Schedule', {
        roomId: item.roomId,
        meetingId: item.meetingId,
        occurrence: item.occurrence
      })
      return
    }
    const label =
      value === 'one'
        ? t('Cancel this one')
        : repeating
          ? t('Cancel every one')
          : t('Cancel meeting')
    await afterSheet()
    const sure = await confirm({
      title: item.title,
      message: label,
      action: label,
      cancel: t('Back'),
      destructive: true
    })
    if (!sure) return
    try {
      await cancelMeeting(item, { only: value === 'one' })
    } catch (err: any) {
      setNote({
        text: t("Couldn't cancel the meeting") + ': ' + t(err?.message || ''),
        kind: 'warn'
      })
    }
  }

  return (
    <Screen>
      {top}
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={{ paddingHorizontal: 20, gap: 6, paddingTop: 4 }}>
          <Eyebrow color={on ? theme.success : item.cancelled ? theme.danger : theme.accent}>
            {eyebrow}
          </Eyebrow>
          <T
            size={26}
            weight={800}
            lineHeight={32}
            accessibilityRole='header'
            color={item.cancelled ? theme.text3 : theme.text}
            style={
              item.cancelled ? { textDecorationLine: 'line-through' } : { letterSpacing: -0.26 }
            }
          >
            {item.title}
          </T>
          <Line icon='clock'>
            {dayName(item.start, { long: true }) +
              ' · ' +
              timeRange(item) +
              ' · ' +
              lengthName(item.minutes)}
          </Line>
          {zone ? <Line icon='globe'>{zone}</Line> : null}
          {repeating ? <Line icon='repeat'>{repeatLabel(meeting)}</Line> : null}
          {/* 1.0.21: a meeting made from times proposed has the proposal's id */}
          {(() => {
            const from = ballots.proposalById(item.roomId, item.meetingId)
            return from && from.picked !== null ? (
              <Line icon='cal'>
                {t('Picked from {count} proposed times', { count: from.slots.length })}
              </Line>
            ) : null
          })()}
          <Line icon='people'>
            {t('In {room} · organized by {name}', {
              room: roomName(item.roomId),
              name: nameOf(item.roomId, item.organizer)
            })}
          </Line>
        </View>

        {note ? (
          <Strip kind={note.kind} style={{ marginTop: 12, marginHorizontal: 16 }}>
            {note.text}
          </Strip>
        ) : null}
        {locked ? (
          <Strip kind='warn' icon='lock' style={{ marginTop: 12, marginHorizontal: 16 }}>
            {locked}
          </Strip>
        ) : null}

        <View style={{ paddingHorizontal: 16, gap: 10, marginTop: 16 }}>
          {!item.cancelled && !ended ? <Rsvp item={item} full /> : null}
          {joinable(item, now) ? (
            <Button
              label={t('Join')}
              kind='green'
              icon='phone'
              wide
              onPress={() => joinMeeting(item)}
            />
          ) : null}
          {standup && found ? (
            <Button
              label={isFilled(mine) ? summary(found, { short: true }) : t('Fill in your check-in')}
              icon={isFilled(mine) ? 'check' : undefined}
              wide
              onPress={() =>
                navigation.navigate('meetings.Checkin', {
                  roomId: item.roomId,
                  meetingId: item.meetingId,
                  occurrence: item.occurrence
                })
              }
            />
          ) : null}
          {call ? (
            <Button label={t('Open the notes')} kind='ghost' wide onPress={() => openNotes(item)} />
          ) : null}
        </View>

        {item.description ? (
          <T
            size={15}
            color={theme.text2}
            style={{ marginHorizontal: 20, marginTop: 16 }}
            selectable
          >
            {item.description}
          </T>
        ) : null}

        {repeating ? (
          <View style={{ marginHorizontal: 16, marginTop: 16 }}>
            <LastTime
              roomId={item.roomId}
              meetingId={item.meetingId}
              occurrence={item.occurrence}
            />
          </View>
        ) : null}
        {!item.cancelled ? (
          <View style={{ marginHorizontal: 16, marginTop: 12 }}>
            <PrepareCard
              roomId={item.roomId}
              meetingId={item.meetingId}
              occurrence={item.occurrence}
            />
          </View>
        ) : null}

        {item.agenda.length ? (
          <>
            <SectionHead
              title={t('Agenda')}
              extra={t('{total} of {length} min', { total, length: item.minutes })}
              over={total > item.minutes}
            />
            <Group>
              {item.agenda.map((entry, i) => (
                <View
                  key={i}
                  accessible
                  accessibilityLabel={[
                    String(i + 1),
                    entry.title,
                    entry.minutes ? t('{count} min', { count: entry.minutes }) : '',
                    entry.owner ? whoName(item.roomId, entry.owner) : ''
                  ]
                    .filter(Boolean)
                    .join(', ')}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    minHeight: 52,
                    paddingVertical: 10,
                    paddingHorizontal: theme.android ? 20 : 16,
                    backgroundColor: theme.ios ? theme.surface : 'transparent'
                  }}
                >
                  <T size={12} mono muted>
                    {String(i + 1)}
                  </T>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T weight={600}>{entry.title}</T>
                    {entry.notes ? (
                      <T size={13} muted>
                        {entry.notes}
                      </T>
                    ) : null}
                    {entry.owner ? (
                      <View
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}
                      >
                        <Face roomId={item.roomId} keyHex={entry.owner} size={20} />
                        <T size={13} muted>
                          {whoName(item.roomId, entry.owner)}
                        </T>
                      </View>
                    ) : null}
                  </View>
                  {entry.minutes ? (
                    <T size={15} mono muted>
                      {t('{count} min', { count: entry.minutes })}
                    </T>
                  ) : null}
                </View>
              ))}
            </Group>
          </>
        ) : null}

        <SectionHead
          title={
            answers.yes.length === 0
              ? t('Nobody answered yet')
              : answers.yes.length === 1
                ? t('1 going')
                : t('{count} going', { count: answers.yes.length })
          }
          extra={answers.maybe.length ? t('{count} maybe', { count: answers.maybe.length }) : ''}
        />
        {answers.yes.length + answers.maybe.length + answers.no.length > 0 ? (
          <Group>
            {(['yes', 'maybe', 'no'] as Answer[]).flatMap((value) =>
              answers[value].map((key) => (
                <PersonRow key={key} item={item} keyHex={key} value={value} />
              ))
            )}
          </Group>
        ) : null}
      </ScrollView>
      <CalendarSheet
        item={item}
        meeting={meeting}
        visible={sharing}
        onClose={() => setSharing(false)}
        onNote={setNote}
      />
      <ChoiceSheet
        visible={managing}
        choices={manageChoices}
        onPick={manage}
        onClose={() => setManaging(false)}
      />
    </Screen>
  )
}

function Line({ icon, children }: { icon: string; children: string }) {
  const theme = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
      <View style={{ marginTop: 1 }}>
        <Glyph name={icon} size={18} color={theme.text3} />
      </View>
      <T size={15} color={theme.text2} style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  )
}

function SectionHead({ title, extra, over }: { title: string; extra?: string; over?: boolean }) {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: 8,
        marginTop: 22,
        marginHorizontal: 20,
        marginBottom: 2
      }}
    >
      <T
        size={12}
        weight={600}
        color={theme.text4}
        accessibilityRole='header'
        style={{ letterSpacing: 1.2, textTransform: 'uppercase' }}
      >
        {title}
      </T>
      {extra ? (
        <T size={12} mono color={over ? theme.warning : theme.text4}>
          {extra}
        </T>
      ) : null}
    </View>
  )
}

export function Face({ roomId, keyHex, size }: { roomId: string; keyHex: string; size: number }) {
  const who = person(roomId, keyHex)
  return (
    <Avatar
      name={who.name || who.tag}
      look={Number.isInteger(who.look) ? who.look : 0}
      photo={who.photo ?? null}
      size={size}
    />
  )
}

function PersonRow({ item, keyHex, value }: { item: Item; keyHex: string; value: Answer }) {
  const theme = useTheme()
  const label = { yes: t('Going'), maybe: t('Maybe'), no: t("Can't") }[value]
  const color = { yes: theme.success, maybe: theme.warning, no: theme.danger }[value]
  const name = whoName(item.roomId, keyHex)
  return (
    <View
      accessible
      accessibilityLabel={[name, keyHex === item.organizer ? t('Organizer') : '', label]
        .filter(Boolean)
        .join(', ')}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 52,
        paddingVertical: 8,
        paddingHorizontal: theme.android ? 20 : 16,
        backgroundColor: theme.ios ? theme.surface : 'transparent'
      }}
    >
      <Face roomId={item.roomId} keyHex={keyHex} size={34} />
      <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T weight={600} numberOfLines={1} style={{ flexShrink: 1 }}>
          {name}
        </T>
        {keyHex === item.organizer ? <Chip label={t('Organizer')} small kind='accent' /> : null}
      </View>
      <T size={13} weight={700} color={color}>
        {label}
      </T>
    </View>
  )
}
