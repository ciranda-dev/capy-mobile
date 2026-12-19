// One occurrence on Upcoming (mobile.css .meet, the desktop's upcoming-row): its start and length
// in the accent box, the title, one line of what matters now (the room, how it repeats or who
// organizes it, who's going or the agenda's size, your check-in still to write, the minutes of
// one that ended), and on the end side Join while its call can be joined, your answer otherwise.
import { Pressable, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../../theme/theme'
import { Button, Chip, T } from '../../../ui'
import { LANGUAGES, t, tIn } from '../../../i18n'
import type { Item } from '../sane'
import {
  answersOf,
  callOf,
  isOn,
  joinable,
  meetingOf,
  myKey,
  nameOf,
  repeats,
  roomName
} from '../state'
import {
  dayName,
  lengthName,
  midLine,
  relative,
  repeatLabel,
  timeOf,
  timeRange,
  zoneNote
} from '../time'
import { checkinDue } from '../checkin-state'
import { joinMeeting } from '../actions'
import { Rsvp, rsvpGhosts } from './Rsvp'
import { Reserve } from './Reserve'
import { Pointing } from './Glyph'

export function TimeBox({ start, minutes }: { start: number; minutes: number }) {
  const theme = useTheme()
  return (
    <View
      style={{
        backgroundColor: theme.accentSoft,
        borderRadius: 8,
        paddingVertical: 6,
        paddingHorizontal: 8,
        alignItems: 'center'
      }}
    >
      <Reserve
        align='center'
        variants={[
          timeOf(new Date(2020, 0, 1, 23, 58).getTime()),
          ...LANGUAGES.map(({ code }) => tIn(code, '{count} min', { count: 45 }))
        ].map((text, i) => (
          <T key={i} size={12} mono lineHeight={15}>
            {text}
          </T>
        ))}
      >
        <T size={12} mono color={theme.accent} lineHeight={15}>
          {timeOf(start)}
        </T>
        <T size={12} mono color={theme.accent} lineHeight={15}>
          {lengthName(minutes)}
        </T>
      </Reserve>
    </View>
  )
}

export function meetingLine(item: Item, now = Date.now()) {
  const parts = [roomName(item.roomId)]
  const ended = !item.callId && item.end <= now
  const meeting = meetingOf(item.roomId, item.meetingId)
  const answers = answersOf(item)
  if (item.cancelled) {
    parts.push(relative(item, now))
    return parts.join(' · ')
  }
  if (ended) {
    parts.push(t('ended'))
    if (callOf(item)?.minutes) parts.push(t('minutes ready'))
    return parts.join(' · ')
  }
  if (isOn(item, now)) parts.push(t('now'))
  else if (checkinDue(item, now)) parts.push(t('your check-in not written yet'))
  else if (repeats(meeting ?? item)) parts.push(midLine(repeatLabel(meeting ?? item)))
  else if (item.organizer && item.organizer !== myKey()) {
    parts.push(t('{name} organizes', { name: nameOf(item.roomId, item.organizer) }))
  } else parts.push(relative(item, now))
  const note = zoneNote(item)
  if (note) parts.push(note)
  else if (answers.yes.length) {
    parts.push(
      answers.yes.length === 1 ? t('1 going') : t('{count} going', { count: answers.yes.length })
    )
  } else if (item.agenda.length) {
    parts.push(
      item.agenda.length === 1 ? t('1 item') : t('{count} items', { count: item.agenda.length })
    )
  }
  return parts.join(' · ')
}

export function MeetingRow({ item, now }: { item: Item; now: number }) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const ended = !item.callId && item.end <= now
  const open = () =>
    navigation.navigate('meetings.Details', {
      roomId: item.roomId,
      meetingId: item.meetingId,
      occurrence: item.occurrence
    })
  const line = meetingLine(item, now)
  let end = null
  if (item.cancelled) end = <Chip label={t('Cancelled')} small />
  else if (joinable(item, now)) {
    end = <Button label={t('Join')} kind='green' small onPress={() => joinMeeting(item)} />
  } else if (ended) end = <Pointing name='chev-r' size={18} color={theme.text3} />
  else end = <Rsvp item={item} />
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={[item.title, dayName(item.start), timeRange(item), line].join(', ')}
      onPress={open}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 16,
        backgroundColor: pressed ? theme.rowPressed : theme.surface,
        borderWidth: 1,
        borderColor: theme.border
      })}
    >
      <TimeBox start={item.start} minutes={item.minutes} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T
          weight={700}
          numberOfLines={2}
          color={item.cancelled ? theme.text3 : theme.text}
          style={item.cancelled ? { textDecorationLine: 'line-through' } : undefined}
        >
          {item.title}
        </T>
        <T size={13} muted numberOfLines={3}>
          {line}
        </T>
        {item.changed && !item.cancelled ? (
          <View style={{ marginTop: 4 }}>
            <Chip label={t('Moved')} small kind='accent' />
          </View>
        ) : null}
      </View>
      <Reserve
        variants={[
          ...rsvpGhosts(),
          ...LANGUAGES.map(({ code }) => (
            <Button key={code} label={tIn(code, 'Join')} kind='green' small />
          ))
        ]}
      >
        {end}
      </Reserve>
    </Pressable>
  )
}
