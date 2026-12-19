// A meeting in the room's messages (8.1), the desktop's schedule/card.js: where someone scheduled,
// changed or cancelled one, a card with what it is now (title, when, how it repeats, the agenda's
// size), your answer for its next occurrence (or the one the change was about), Join while it's on,
// a standup's check-in from two days before, and Add to calendar. The message only says which
// meeting; the card reads it from the meeting's signed records, so a message another app wrote
// can't make a card say anything else. The chat area mounts it where the desktop does.
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../theme/theme'
import { Button, Icon, Strip, T } from '../../ui'
import { t } from '../../i18n'
import { meetingOf, nameOf, repeats, joinable, upcomingItems, useMeetings, useNow } from './state'
import { dayName, lengthName, repeatLabel, timeRange, zoneNote } from './time'
import { textOf } from './sane'
import { joinMeeting } from './actions'
import { isFilled, mineOf, progress, soon, summary } from './checkin-state'
import { Rsvp } from './parts/Rsvp'
import { Glyph } from './parts/Glyph'
import { CalendarSheet } from './parts/CalendarSheet'

const VERBS: Record<string, (name: string) => string> = {
  scheduled: (name) => t('{name} scheduled a meeting', { name }),
  changed: (name) => t('{name} changed a meeting', { name }),
  cancelled: (name) => t('{name} cancelled', { name })
}

function Line({ icon, children }: { icon: string; children: string }) {
  const theme = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <Glyph name={icon} size={13} color={theme.text4} />
      <T size={13} muted>
        {children}
      </T>
    </View>
  )
}

export function MeetingCard({
  roomId,
  message
}: {
  roomId: string
  message: {
    from?: string
    at?: number
    meeting?: { id?: unknown; action?: unknown; occurrence?: unknown }
  }
}) {
  useMeetings()
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const now = useNow(30000)
  const [calendar, setCalendar] = useState(false)
  const [note, setNote] = useState<{ text: string; kind?: 'ok' | 'warn' } | null>(null)
  const mine = message?.meeting && typeof message.meeting === 'object' ? message.meeting : {}
  const id = textOf(mine.id, 300)
  const occurrence = textOf(mine.occurrence, 300)
  // an action this app doesn't know is read as a new meeting
  const action =
    typeof mine.action === 'string' && Object.prototype.hasOwnProperty.call(VERBS, mine.action)
      ? mine.action
      : 'scheduled'
  const meeting = meetingOf(roomId, id)
  const by = VERBS[action](nameOf(roomId, textOf(message?.from, 300)))

  const box = {
    marginVertical: 10,
    marginHorizontal: 12,
    paddingTop: 12,
    paddingHorizontal: 14,
    paddingBottom: 14,
    backgroundColor: action === 'cancelled' ? theme.surface : theme.surfaceRaised,
    borderWidth: 1,
    borderColor: theme.borderStrong,
    borderRadius: 16,
    alignSelf: 'center' as const,
    width: '100%' as const,
    maxWidth: 560
  }
  const byLine = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
      <Glyph name={action === 'cancelled' ? 'x' : 'cal'} size={13} color={theme.text4} />
      <T size={12} faint style={{ flex: 1 }}>
        {by}
      </T>
    </View>
  )
  if (!meeting) {
    return (
      <View
        style={box}
        accessible
        accessibilityLabel={by + ', ' + t('This meeting isn’t here yet.')}
      >
        {byLine}
        <T size={14} muted>
          {t('This meeting isn’t here yet.')}
        </T>
      </View>
    )
  }
  const items = upcomingItems().filter((one) => one.roomId === roomId && one.meetingId === id)
  const item =
    (occurrence && items.find((one) => one.occurrence === occurrence)) ||
    items.find((one) => !one.cancelled && (one.end > now || one.callId)) ||
    null
  const cancelled = meeting.cancelled || (action === 'cancelled' && !!item?.cancelled)
  const title = item?.title || meeting.title
  const lines: [string, string][] = []
  if (item) {
    lines.push([
      'clock',
      dayName(item.start) + ' · ' + timeRange(item) + ' · ' + lengthName(item.minutes)
    ])
    const zone = zoneNote(item)
    if (zone) lines.push(['globe', zone])
  } else {
    lines.push(['clock', cancelled ? t('No more dates') : t('Nothing coming up')])
  }
  if (repeats(meeting)) lines.push(['repeat', repeatLabel(meeting)])
  const agenda = item?.agenda || meeting.agenda
  if (agenda.length) {
    lines.push([
      'agenda',
      agenda.length === 1 ? t('1 item') : t('{count} items', { count: agenda.length })
    ])
  }
  const live = !!item && !item.cancelled && !meeting.cancelled
  const checkin = live && item && soon(item, now)
  const found = checkin ? progress(roomId, id, item.occurrence) : null
  const done = checkin ? isFilled(mineOf(roomId, id, item.occurrence)) : false

  return (
    <View style={box}>
      {byLine}
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={[
          title,
          ...lines.map(([, line]) => line),
          cancelled ? t('Cancelled') : ''
        ]
          .filter(Boolean)
          .join(', ')}
        accessibilityState={{ disabled: !item }}
        disabled={!item}
        onPress={() =>
          item &&
          navigation.navigate('meetings.Details', {
            roomId,
            meetingId: id,
            occurrence: item.occurrence
          })
        }
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: 12,
          padding: 4,
          borderRadius: 12,
          backgroundColor: pressed ? theme.surface2 : 'transparent'
        })}
      >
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
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <T
            weight={800}
            color={cancelled ? theme.text3 : theme.text}
            style={cancelled ? { textDecorationLine: 'line-through' } : undefined}
          >
            {title}
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 }}>
            {lines.map(([icon, line], i) => (
              <Line key={i} icon={icon}>
                {line}
              </Line>
            ))}
          </View>
        </View>
        {cancelled || action === 'changed' ? (
          <View
            style={{
              paddingVertical: 2,
              paddingHorizontal: 9,
              borderRadius: 999,
              backgroundColor: cancelled ? theme.dangerSoft : theme.warningSoft
            }}
          >
            <T size={11} weight={700} color={cancelled ? theme.danger : theme.warning}>
              {cancelled ? t('Cancelled') : t('Changed')}
            </T>
          </View>
        ) : null}
      </Pressable>
      {item ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
            marginTop: 10
          }}
        >
          {live && joinable(item, now) ? (
            <Button
              label={t('Join')}
              kind='green'
              small
              icon='phone'
              onPress={() => joinMeeting(item)}
            />
          ) : null}
          {live ? <Rsvp item={item} /> : null}
          {checkin && found ? (
            <Button
              label={done ? summary(found, { short: true }) : t('Fill in your check-in')}
              small
              icon={done ? 'check' : undefined}
              onPress={() =>
                navigation.navigate('meetings.Checkin', {
                  roomId,
                  meetingId: id,
                  occurrence: item.occurrence
                })
              }
            />
          ) : null}
          <Button
            label={t('Add to calendar')}
            small
            kind='quiet'
            icon='cal'
            onPress={() => setCalendar(true)}
          />
        </View>
      ) : null}
      {note ? (
        <Strip kind={note.kind} style={{ marginHorizontal: 0, marginTop: 8, marginBottom: 0 }}>
          {note.text}
        </Strip>
      ) : null}
      {item ? (
        <CalendarSheet
          item={item}
          meeting={meeting}
          visible={calendar}
          onClose={() => setCalendar(false)}
          onNote={(next) => {
            setNote(next)
            setTimeout(() => setNote(null), 4000)
          }}
        />
      ) : null}
    </View>
  )
}
