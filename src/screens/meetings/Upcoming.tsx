// B9 · Upcoming, the second tab (the desktop's schedule/upcoming.js): every room's meetings, day
// by day from today, each with its time, its room and your answer (Going / Maybe inline, the three
// behind your answer), Join while its call can be joined; over them a strip of this week and the
// next, its days dotted where something is, which opens to the whole month to look around in and
// pick a day. Times are this phone's; a meeting set in another zone says so. Schedule a meeting is
// the nav bar's button on iOS and the FAB on Android (spec §3). Over the days, the proposals still
// waiting for a time (1.0.21, find a time), which have no date yet.
import { useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../theme/theme'
import {
  Button,
  EmptyState,
  Icon,
  IconButton,
  LargeTitle,
  Screen,
  Spinner,
  T,
  TopBar
} from '../../ui'
import { t } from '../../i18n'
import type { Item } from './sane'
import {
  fetchRange,
  isLate,
  isLoaded,
  listedRooms,
  retry,
  upcomingItems,
  useMeetings,
  useNow,
  WINDOW
} from './state'
import { DAY, firstOfMonth, isoDate, longDay, startOfDay } from './time'
import { MonthGrid, mondayOf } from './parts/MonthGrid'
import { MeetingRow } from './parts/MeetingRow'
import { Glyph } from './parts/Glyph'
import { WaitingForTime } from './parts/WaitingForTime'

// The occurrences of [from, to): from the list while it reaches, else asked for once
function useRange(from: number, to: number, list: Item[], enabled = true) {
  const listFrom = startOfDay(Date.now())
  const inside = !enabled || (from >= listFrom && to <= listFrom + WINDOW)
  const [fetched, setFetched] = useState<{ key: string; items: Item[] } | null>(null)
  const key = from + ':' + to + ':' + list.length
  useEffect(() => {
    if (inside || fetched?.key === key) return
    let live = true
    fetchRange(from, to)
      .catch(() => [] as Item[]) // no answer: the days show empty, not "Looking…" for ever
      .then((items) => live && setFetched({ key, items }))
    return () => {
      live = false
    }
  }, [inside, key, from, to, fetched?.key])
  if (!enabled) return null
  if (inside) return list.filter((item) => item.start < to && item.end > from)
  return fetched?.key === key ? fetched.items : null
}

function busyOf(items: Item[] | null) {
  const busy = new Map<number, number>()
  for (const item of items || []) {
    if (item.cancelled) continue
    const day = startOfDay(item.start)
    busy.set(day, (busy.get(day) || 0) + 1)
  }
  return busy
}

function dayTitle(day: number, now: number) {
  const today = startOfDay(now)
  if (day === today) return t('Today') + ' · ' + longDay(day)
  if (Math.round((day - today) / DAY) === 1) return t('Tomorrow') + ' · ' + longDay(day)
  return longDay(day)
}

function byDay(items: Item[]) {
  const days = new Map<number, Item[]>()
  for (const item of items) {
    const day = startOfDay(item.start)
    if (!days.has(day)) days.set(day, [])
    days.get(day)!.push(item)
  }
  return [...days.entries()].sort((a, b) => a[0] - b[0])
}

export function Upcoming() {
  useMeetings()
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const now = useNow(20000)
  const [expanded, setExpanded] = useState(false)
  const [month, setMonth] = useState(() => firstOfMonth(Date.now()))
  const [picked, setPicked] = useState<number | null>(null)
  const list = upcomingItems()
  const rooms = listedRooms()
  const canSchedule = rooms.length > 0

  // The strip: this week's Monday and two weeks on; the month: its first to the next first
  const monday = mondayOf(now)
  const stripTo = startOfDay(monday + 14 * DAY + DAY / 2)
  const monthEnd = useMemo(() => {
    const date = new Date(month)
    return new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime()
  }, [month])
  const shown = useRange(expanded ? month : monday, expanded ? monthEnd : stripTo, list)
  const busy = busyOf(shown)
  const pickedFrom = picked ?? 0
  const pickedItems = useRange(
    pickedFrom,
    startOfDay(pickedFrom + DAY + DAY / 2),
    list,
    picked !== null
  )

  const schedule = () =>
    navigation.navigate(
      'meetings.Schedule',
      picked !== null ? { date: isoDate(picked) } : undefined
    )

  // From today on: what's on or coming, and today's that ended (their minutes)
  const today = startOfDay(now)
  const coming = list.filter((item) => item.start >= today || item.end > now || item.callId)
  const days = byDay(coming)

  let body
  if (!isLoaded()) {
    body = isLate(now) ? (
      <View style={{ alignItems: 'center', gap: 12, paddingVertical: 32, paddingHorizontal: 20 }}>
        <T muted align='center' accessibilityRole='alert'>
          {t('Something went wrong. Try again.')}
        </T>
        <Button label={t('Try again')} small onPress={retry} />
      </View>
    ) : (
      <View style={{ alignItems: 'center', gap: 12, paddingVertical: 32 }}>
        <Spinner size={24} />
        <T muted>{t('Looking at your rooms…')}</T>
      </View>
    )
  } else if (picked !== null) {
    body = (
      <View>
        <View style={{ flexDirection: 'row', paddingHorizontal: 12, marginTop: 8 }}>
          <Button
            label={t('All upcoming')}
            kind='quiet'
            small
            icon='chev-l'
            onPress={() => setPicked(null)}
          />
        </View>
        {pickedItems === null ? (
          <View style={{ alignItems: 'center', paddingVertical: 24 }}>
            <T muted>{t('Looking…')}</T>
          </View>
        ) : pickedItems.length === 0 ? (
          <View
            style={{ alignItems: 'center', gap: 12, paddingVertical: 24, paddingHorizontal: 20 }}
          >
            <T muted align='center'>
              {t('Nothing on this day.')}
            </T>
            <Button
              label={t('Schedule on this day')}
              icon='plus'
              small
              kind='ghost'
              disabled={!canSchedule || picked < today}
              onPress={schedule}
            />
          </View>
        ) : (
          <Day title={dayTitle(picked, now)} items={pickedItems} now={now} />
        )}
      </View>
    )
  } else if (days.length === 0) {
    body = (
      <View style={{ paddingTop: 24 }}>
        <EmptyState
          title={t('Nothing scheduled')}
          text={
            canSchedule
              ? t(
                  'Schedule a standup, a 1:1 or an interview with an agenda. Everyone in the room sees it, answers, and gets a reminder.'
                )
              : t('Meetings live in rooms. Create or join a room, then schedule one there.')
          }
        >
          <Button
            label={t('Schedule a meeting')}
            kind='primary'
            icon='cal'
            disabled={!canSchedule}
            onPress={schedule}
            style={{ marginTop: 8 }}
          />
        </EmptyState>
      </View>
    )
  } else {
    body = days.map(([day, items]) => (
      <Day key={day} title={dayTitle(day, now)} items={items} now={now} />
    ))
  }

  return (
    <Screen>
      <TopBar
        title={theme.android ? t('Upcoming') : undefined}
        titleAlign='start'
        actions={
          theme.ios ? (
            <ScheduleButton disabled={!canSchedule} onPress={schedule} />
          ) : (
            <IconButton
              name='cal'
              label={expanded ? t('Hide the month') : t('Show the month')}
              variant={expanded ? 'on' : undefined}
              onPress={() => setExpanded(!expanded)}
            />
          )
        }
      />
      <ScrollView contentContainerStyle={{ paddingBottom: theme.android ? 96 : 24 }}>
        <LargeTitle>{t('Upcoming')}</LargeTitle>
        <View style={{ paddingHorizontal: 20 }}>
          <MonthGrid
            mode={expanded ? 'month' : 'strip'}
            month={month}
            picked={picked}
            busy={busy}
            now={now}
            onPick={(day) => setPicked(picked === day ? null : day)}
            onShift={(step) => {
              const date = new Date(month)
              setMonth(new Date(date.getFullYear(), date.getMonth() + step, 1).getTime())
            }}
            onToday={() => {
              setMonth(firstOfMonth(Date.now()))
              setPicked(null)
            }}
          />
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={expanded ? t('Hide the month') : t('Show the month')}
            accessibilityState={{ expanded }}
            onPress={() => setExpanded(!expanded)}
            hitSlop={8}
            style={{ alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 2 }}
          >
            <View style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}>
              <Icon name='chev-d' size={18} color={theme.text4} />
            </View>
          </Pressable>
        </View>
        {picked === null && isLoaded() ? <WaitingForTime now={now} /> : null}
        {body}
      </ScrollView>
      {theme.android ? <Fab disabled={!canSchedule} onPress={schedule} /> : null}
    </Screen>
  )
}

function Day({ title, items, now }: { title: string; items: Item[]; now: number }) {
  const theme = useTheme()
  return (
    <View>
      <T
        size={12}
        weight={600}
        color={theme.text4}
        accessibilityRole='header'
        style={{
          letterSpacing: 1.2,
          textTransform: 'uppercase',
          marginTop: 12,
          marginHorizontal: 20,
          marginBottom: 10
        }}
      >
        {title}
      </T>
      <View style={{ paddingHorizontal: 20, gap: 8 }}>
        {items.map((item) => (
          <MeetingRow key={item.roomId + item.meetingId + item.occurrence} item={item} now={now} />
        ))}
      </View>
    </View>
  )
}

// iOS: the nav bar's button
function ScheduleButton({ disabled, onPress }: { disabled: boolean; onPress: () => void }) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={t('Schedule a meeting')}
      accessibilityHint={disabled ? t('Create or join a room first') : undefined}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? theme.rowPressed : 'transparent'
      })}
    >
      <Glyph name='cal' color={disabled ? theme.btn2InkOff : theme.text} />
    </Pressable>
  )
}

// Android: the FAB (mobile.css .fab: 56, 16 radius, the accent, at the end corner)
function Fab({ disabled, onPress }: { disabled: boolean; onPress: () => void }) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={t('Schedule a meeting')}
      accessibilityHint={disabled ? t('Create or join a room first') : undefined}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        position: 'absolute',
        end: 20,
        bottom: 20,
        width: 56,
        height: 56,
        borderRadius: 16,
        backgroundColor: disabled
          ? theme.btnPrimaryBgOff
          : pressed
            ? theme.btnPrimaryBgActive
            : theme.accent,
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 6,
        shadowColor: '#000',
        shadowOpacity: 0.35,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 8 }
      })}
    >
      <Icon name='plus' color={disabled ? theme.btnPrimaryInkOff : theme.onAccent} />
    </Pressable>
  )
}
