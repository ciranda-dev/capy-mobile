// Room info → Meetings: the room's meetings. First what is scheduled (the meetings area's state: each
// meeting's next occurrence, opening its details, and + to schedule one), then the desktop's
// Meetings panel (11.4, chat/insights.js): the meetings held, one by one, and a repeating one over
// time, its latest six against the five before, with who talks and who stays quiet, worked out by
// the worker ('get-insights', series.js) from when each person's own voice detector heard them, so
// everyone sees the same numbers. "Your speaking" is yours alone. Never a number for the whole room.
import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import * as bus from '../../worker/bus'
import { Avatar, Button, IconButton, Screen, Spinner, T, TopBar } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t, lang } from '../../i18n'
import { getMe } from '../../store/me'
import { lookOf } from '../../ui/Avatar'
import { nameOf, useRoom, type Room } from '../../store/rooms'
import { lengthOf } from '../call/lib/clock'
import { nextOfMeeting, roomMeetings, repeats, useMeetings } from '../meetings/state'
import { dayName, midLine, repeatLabel, timeOf } from '../meetings/time'
import { Glyph } from './parts/Glyph'
import { useRoomId } from './parts/roomParam'

const LATE = 20000

type Data = { meetings: any[]; series: any[]; you: any[] }
const records = (items: unknown): any[] =>
  Array.isArray(items) ? items.filter((item) => item && typeof item === 'object') : []
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

export function MeetingsScreen() {
  const room = useRoom(useRoomId())
  if (!room || room.secure) return <Screen>{null}</Screen>
  return <Meetings room={room} />
}

function Meetings({ room }: { room: Room }) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const [data, setData] = useState<Data | null>(null)
  const [late, setLate] = useState(false)
  useMeetings()
  const ask = useCallback(() => {
    setLate(false)
    bus.send({ type: 'get-insights', roomId: room.id })
  }, [room.id])
  useEffect(() => {
    ask()
    const timer = setTimeout(() => setLate(true), LATE)
    return () => clearTimeout(timer)
  }, [ask])
  bus.useWorker('room-insights', (message) => {
    if (message.roomId !== room.id) return
    setData({
      meetings: records(message.meetings),
      series: records(message.series),
      you: records(message.you)
    })
  })
  // A call ended, or its minutes came: read them again
  bus.useWorker('calls', (message) => {
    if (message.roomId === room.id) ask()
  })
  const held = data?.meetings.length ?? 0
  const open = (callId: string) =>
    navigation.navigate('call.Notes', { roomId: room.id, callId, tab: 'insights' })
  const scheduled = roomMeetings(room.id)
    .map((meeting) => ({ meeting, item: nextOfMeeting(room.id, meeting.id) }))
    .filter((entry) => entry.item)
    .sort((a, b) => a.item!.start - b.item!.start)
  return (
    <Screen>
      <TopBar
        back={t('Room info')}
        title={t('Meetings')}
        subtitle={
          data ? (held === 1 ? t('1 held') : t('{count} held', { count: held })) : room.name || ''
        }
        actions={
          room.banned ? null : (
            <IconButton
              name='plus'
              label={t('Schedule a meeting')}
              variant='accent'
              onPress={() => navigation.navigate('meetings.Schedule', { roomId: room.id })}
            />
          )
        }
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}>
        {scheduled.length ? (
          <>
            <Label>{t('Upcoming')}</Label>
            {scheduled.map(({ meeting, item }) => (
              <Pressable
                key={meeting.id}
                accessibilityRole='button'
                onPress={() =>
                  navigation.navigate('meetings.Details', {
                    roomId: room.id,
                    meetingId: meeting.id,
                    occurrence: item!.occurrence
                  })
                }
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  padding: 12,
                  borderRadius: 16,
                  backgroundColor: pressed ? theme.rowPressed : theme.surface,
                  borderWidth: 1,
                  borderColor: theme.border,
                  marginBottom: 8
                })}
              >
                <View
                  style={{
                    backgroundColor: theme.accentSoft,
                    borderRadius: 8,
                    paddingHorizontal: 8,
                    paddingVertical: 6,
                    alignItems: 'center'
                  }}
                >
                  <T size={12} mono color={theme.accent} lineHeight={15}>
                    {dayName(item!.start)}
                  </T>
                  <T size={12} mono color={theme.accent} lineHeight={15}>
                    {timeOf(item!.start)}
                  </T>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T weight={600} numberOfLines={1}>
                    {item!.title || meeting.title}
                  </T>
                  <T size={13} muted numberOfLines={1}>
                    {repeats(meeting) ? midLine(repeatLabel(meeting)) : t("Doesn't repeat")}
                  </T>
                </View>
                <Glyph name='chev-r' size={18} color={theme.text4} />
              </Pressable>
            ))}
          </>
        ) : null}
        {!data ? (
          late ? (
            <View style={{ alignItems: 'center', gap: 10, marginTop: 32 }}>
              <T size={14} muted>
                {t('Something went wrong. Try again.')}
              </T>
              <Button small label={t('Try again')} onPress={ask} />
            </View>
          ) : (
            <View style={{ alignItems: 'center', gap: 10, marginTop: 32 }}>
              <Spinner size={24} />
              <T size={14} muted>
                {t('Reading the meetings…')}
              </T>
            </View>
          )
        ) : data.meetings.length === 0 ? (
          <T size={14} muted align='center' style={{ marginTop: 32 }}>
            {t('No meetings held yet. After a call, it shows up here with how the talking went.')}
          </T>
        ) : (
          <>
            {data.series.length ? (
              <>
                <Label>{t('Repeating meetings')}</Label>
                {data.series.map((series, i) => (
                  <SeriesCard key={i} room={room} series={series} onOpen={open} />
                ))}
              </>
            ) : null}
            <Label>{t('Every meeting')}</Label>
            {data.meetings.map((item, i) => (
              <MeetingRow key={item.callId || i} room={room} item={item} onOpen={open} />
            ))}
            {data.you.length ? <YourSpeaking you={data.you} onOpen={open} /> : null}
          </>
        )}
        <T size={12} muted style={{ marginTop: 18 }}>
          {t(
            'From when each voice was heard, never what was said. Everyone sees the same numbers.'
          )}
        </T>
      </ScrollView>
    </Screen>
  )
}

function Label({ children }: { children: string }) {
  const theme = useTheme()
  return (
    <T
      size={12}
      weight={600}
      color={theme.text4}
      accessibilityRole='header'
      style={{
        letterSpacing: 1.2,
        textTransform: 'uppercase',
        marginTop: 20,
        marginBottom: 8,
        marginHorizontal: 4
      }}
    >
      {children}
    </T>
  )
}

// A repeating meeting: its latest six as bars (how long each ran, a line where it was planned to
// end), the latest against the five before it, and who talks and who stays quiet
function SeriesCard({
  room,
  series,
  onOpen
}: {
  room: Room
  series: any
  onOpen: (callId: string) => void
}) {
  const theme = useTheme()
  const occurrences = records(series.occurrences)
  if (!occurrences.length) return null
  const plannedMs = num(series.plannedMs)
  const longest = Math.max(1, plannedMs, ...occurrences.map((item) => num(item.durationMs)))
  const latest = occurrences[occurrences.length - 1]
  const facts = [t('Latest ran {length}', { length: lengthOf(num(latest.durationMs)) })]
  if (plannedMs) facts.push(t('planned {length}', { length: lengthOf(plannedMs) }))
  if (num(latest.decisions) > 0) {
    facts.push(
      latest.decisions === 1 ? t('1 decision') : t('{count} decisions', { count: latest.decisions })
    )
  }
  if (typeof series.previousMs === 'number') {
    facts.push(
      t('the {count} before: {length} on average', {
        count: occurrences.length - 1,
        length: lengthOf(num(series.previousMs))
      })
    )
  }
  const BAR_HEIGHT = 88
  return (
    <View
      style={{
        padding: 14,
        borderRadius: 16,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border,
        marginBottom: 10,
        gap: 10
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <T weight={700} numberOfLines={1} style={{ flexShrink: 1 }}>
          {series.title || t('Meeting')}
        </T>
        <T size={12.5} muted>
          {t('{freq} · the latest {count}', {
            freq: freqLabel(series.freq),
            count: occurrences.length
          })}
        </T>
      </View>
      <View
        style={{ height: BAR_HEIGHT + 18, flexDirection: 'row', gap: 6, alignItems: 'flex-end' }}
      >
        {occurrences.map((item, i) => {
          const height = Math.max(3, Math.round((num(item.durationMs) / longest) * BAR_HEIGHT))
          const over =
            typeof item.plannedMs === 'number' && num(item.durationMs) > num(item.plannedMs) * 1.1
          return (
            <Pressable
              key={i}
              accessibilityRole='button'
              accessibilityLabel={t('{day}: ran {length}', {
                day: shortDay(item.startedAt),
                length: lengthOf(num(item.durationMs))
              })}
              onPress={() => onOpen(item.callId)}
              style={{ flex: 1, alignItems: 'center', gap: 4 }}
            >
              <View
                style={{
                  width: '100%',
                  height,
                  borderRadius: 6,
                  backgroundColor: over ? theme.warning : theme.accent,
                  opacity: i === occurrences.length - 1 ? 1 : 0.6
                }}
              />
              <T size={10} mono muted lineHeight={14}>
                {shortDay(item.startedAt)}
              </T>
            </Pressable>
          )
        })}
        {plannedMs ? (
          <View
            pointerEvents='none'
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 18 + Math.min(1, plannedMs / longest) * BAR_HEIGHT,
              borderTopWidth: 1,
              borderStyle: 'dashed',
              borderColor: theme.text4
            }}
          />
        ) : null}
      </View>
      <T size={13} muted>
        {facts.join(' · ')}
      </T>
      {records(series.people).map((person) => (
        <View key={person.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Face room={room} personKey={person.key} size={22} />
          <T size={13.5} numberOfLines={1} style={{ width: 90 }}>
            {personName(room, person.key)}
          </T>
          <View
            style={{
              flex: 1,
              height: 6,
              borderRadius: 3,
              backgroundColor: theme.surface2,
              overflow: 'hidden'
            }}
          >
            <View
              style={{
                width: `${Math.round(num(person.share) * 100)}%`,
                height: '100%',
                backgroundColor: theme.accent
              }}
            />
          </View>
          <T
            size={12}
            mono
            muted
            style={{ width: 40, textAlign: 'right', fontVariant: ['tabular-nums'] }}
          >
            {Math.round(num(person.share) * 100) + '%'}
          </T>
          {num(person.quiet) > 0 ? (
            <T
              size={12}
              color={theme.warning}
              accessibilityLabel={
                num(person.present) === 1
                  ? t('Spoke less than half of an even share in the one meeting they were in')
                  : t('Spoke less than half of an even share in {count} of {total} meetings', {
                      count: num(person.quiet),
                      total: num(person.present)
                    })
              }
            >
              {t('quiet {count}/{total}', { count: num(person.quiet), total: num(person.present) })}
            </T>
          ) : null}
        </View>
      ))}
    </View>
  )
}

// One held meeting: what it was, when, how long against what was planned, who talked, tasks
function MeetingRow({
  room,
  item,
  onOpen
}: {
  room: Room
  item: any
  onOpen: (callId: string) => void
}) {
  const theme = useTheme()
  const facts = [lengthOf(num(item.durationMs))]
  if (typeof item.plannedMs === 'number') {
    facts.push(t('planned {length}', { length: lengthOf(num(item.plannedMs)) }))
  }
  if (num(item.decisions) > 0) {
    facts.push(
      item.decisions === 1 ? t('1 decision') : t('{count} decisions', { count: item.decisions })
    )
  }
  const tasks = item.tasks && typeof item.tasks === 'object' ? item.tasks : {}
  if (num(tasks.total) > 0) {
    facts.push(
      (num(tasks.total) === 1
        ? t('{done} of 1 task done', { done: num(tasks.done) })
        : t('{done} of {total} tasks done', { done: num(tasks.done), total: num(tasks.total) })) +
        (num(tasks.late) > 0
          ? ' · ' + (num(tasks.late) === 1 ? t('1 late') : t('{count} late', { count: tasks.late }))
          : '')
    )
  }
  const talking = records(item.people).filter((person) => num(person.talkMs) > 0)
  const names = talking.map(
    (person) => personName(room, person.key) + ' ' + Math.round(num(person.share) * 100) + '%'
  )
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityHint={t('Open the notes of that meeting')}
      onPress={() => onOpen(item.callId)}
      style={({ pressed }) => ({
        paddingVertical: 10,
        paddingHorizontal: 4,
        borderBottomWidth: 1,
        borderColor: theme.border,
        gap: 4,
        backgroundColor: pressed ? theme.rowPressed : 'transparent'
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <T weight={600} numberOfLines={1} style={{ flex: 1 }}>
          {item.title || t('Call')}
        </T>
        <T size={12} mono muted>
          {dayAndTime(item.startedAt)}
        </T>
      </View>
      <T size={13} muted>
        {facts.join(' · ')}
      </T>
      {talking.length ? (
        <View
          style={{ flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', gap: 2 }}
        >
          {talking.map((person) => (
            <View
              key={person.key}
              style={{
                flexGrow: num(person.share),
                backgroundColor: theme.looks[lookOfKey(room, person.key)]
              }}
            />
          ))}
        </View>
      ) : null}
      <T size={12.5} muted>
        {names.length ? names.join(' · ') : t('No sound was detected on anyone’s mic.')}
      </T>
    </Pressable>
  )
}

// Your speaking over your latest meetings: yours alone, from your own transcript
function YourSpeaking({ you, onOpen }: { you: any[]; onOpen: (callId: string) => void }) {
  const theme = useTheme()
  return (
    <View>
      <Label>{t('Your speaking')}</Label>
      {you.map((item, i) => {
        const bits: string[] = []
        if (num(item.wpm) > 0) bits.push(t('{count} words a minute', { count: item.wpm }))
        if (Number.isFinite(item.fillersPerMinute)) {
          bits.push(
            t('{count} fillers a minute', { count: Number(item.fillersPerMinute).toFixed(1) })
          )
        }
        if (num(item.pauses) > 0) {
          bits.push(
            num(item.pauses) === 1
              ? t('1 long pause')
              : t('{count} long pauses', { count: item.pauses })
          )
        }
        return (
          <Pressable
            key={item.callId || i}
            accessibilityRole='button'
            onPress={() => onOpen(item.callId)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              gap: 10,
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderColor: theme.border,
              backgroundColor: pressed ? theme.rowPressed : 'transparent'
            })}
          >
            <T size={12} mono muted style={{ width: 56 }}>
              {shortDay(item.startedAt)}
            </T>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={14} weight={600} numberOfLines={1}>
                {item.title || t('Call')}
              </T>
              <T size={12.5} muted>
                {bits.join(' · ') ||
                  (num(item.words) === 1
                    ? t('1 word')
                    : t('{count} words', { count: num(item.words) }))}
              </T>
            </View>
          </Pressable>
        )
      })}
      <T size={12} muted style={{ marginTop: 8 }}>
        {t(
          'Signals from your own transcript, meeting by meeting: not a diagnosis. Only you see this; nobody else’s is ever read this way.'
        )}
      </T>
    </View>
  )
}

function Face({ room, personKey, size }: { room: Room; personKey: string; size: number }) {
  const member = room.members.get(personKey)
  const me = getMe()
  const person = member || (me?.key === personKey ? me : null)
  return (
    <Avatar
      name={person?.name || '#'}
      look={person?.look ?? lookOf(personKey)}
      photo={person?.photo}
      size={size}
    />
  )
}

function lookOfKey(room: Room, key: string) {
  return room.members.get(key)?.look ?? lookOf(key)
}

function personName(room: Room, key: string) {
  return getMe()?.key === key ? t('You') : nameOf(room, key)
}

function freqLabel(freq: unknown) {
  if (freq === 'daily') return t('Daily')
  if (freq === 'weekdays') return t('Weekdays')
  if (freq === 'weekly') return t('Weekly')
  if (freq === 'biweekly') return t('Every two weeks')
  if (freq === 'monthly') return t('Monthly')
  return t('Repeats')
}

function shortDay(ms: unknown) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return ''
  return new Date(ms).toLocaleDateString(lang, { month: 'short', day: 'numeric' })
}

function dayAndTime(ms: unknown) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return ''
  return (
    shortDay(ms) +
    ' · ' +
    new Date(ms).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })
  )
}
