// The open room's messages, as the desktop's messages.js rows() lays them out: day dividers, the
// "You joined" line where you came in, NEW MESSAGES where your news start, the lines only the
// worker writes (someone left, the room renamed, its picture changed), a meeting's card, the card of
// times proposed for one (1.0.21, find a time), a card for
// each call that ended (the call area's CallCards, where it ended among the messages), bubbles
// grouped by author, your sends still on their way at the end, and "Bruno is typing…". A reply in a
// thread isn't here unless it was also sent to the room (12.10). An inverted FlatList keeps the
// newest at the bottom; scrolling up brings older pages from the worker ('older').
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  FlatList,
  Pressable,
  View,
  type LayoutChangeEvent,
  type ViewabilityConfigCallbackPairs,
  type ViewProps,
  type ViewToken
} from 'react-native'
import { useIsFocused } from '@react-navigation/native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { dayLabel, sameDay, timeOf } from '../../../store/format'
import {
  askOlder,
  authorOf,
  inMainChat,
  isBlocked,
  markRead,
  nameOf,
  startsGroup,
  threadsOf,
  type Room
} from '../../../store/rooms'
import { EmptyState, Icon, T } from '../../../ui'
import { CallCards } from '../../call'
import { MeetingCard, ProposalCard } from '../../meetings'
import { pending as pendingTexts, pendingOf } from '../lib/sends'
import { jobs, jobsOf, setOnScreen } from '../lib/files'
import { kept } from '../lib/kept'
import { swiping } from '../lib/compose'
import { shots } from '../lib/screenshots'
import { EASE, SLOT, glowTotal, spinnerWait } from '../lib/jump'
import { followCalm, isCalm } from '../lib/calm'
import { MessageRow, lookOf, type RowActions } from './Bubble'
import { createJumper, type Jumper } from './jumper'
import { PendingFiles } from './PendingFiles'
import * as perf from '../../../lib/perf'
import * as frames from '../../../lib/frames'

export type Row =
  | { kind: 'start'; key: string }
  | { kind: 'day'; key: string; label: string }
  | { kind: 'joined'; key: string; text: string }
  | { kind: 'new'; key: string }
  | { kind: 'line'; key: string; text: string; danger?: boolean }
  | { kind: 'meeting'; key: string; message: any }
  | { kind: 'proposal'; key: string; message: any }
  | { kind: 'call'; key: string; call: any }
  | {
      kind: 'message'
      key: string
      message: any
      first: boolean
      last: boolean
      newestMine: boolean
      look?: string // what its bubble shows of the room (Bubble lookOf), set once the rows are made
    }
  | { kind: 'files'; key: string; job: any }
  | { kind: 'typing'; key: string; text: string }
  | { kind: 'empty'; key: string; title: string; text: string }

export function typingText(room: Room) {
  if (!room.typing.length) return ''
  const names = room.typing.map((key) => nameOf(room, key))
  return names.length === 1
    ? t('{name} is typing…', { name: names[0] })
    : names.length === 2
      ? t('{name} and {other} are typing…', { name: names[0], other: names[1] })
      : t('{count} people are typing…', { count: names.length })
}

// The rows of the room's chat, oldest first
export function rowsOf(
  room: Room,
  extra: { texts: any[]; files: any[]; shots?: { key: string; at: number }[] }
): Row[] {
  const items: Row[] = []
  const shown = room.history.filter((message) => !isBlocked(room, message) && inMainChat(message))
  const myNewest = [...room.history]
    .reverse()
    .find((message) => message.mine && inMainChat(message))
  const joined =
    room.joined && room.history.length > 0 && room.history[0].at < room.joined ? room.joined : null
  let joinedShown = false
  let previous: any = null
  let group: Extract<Row, { kind: 'message' }> | null = null
  if (room.reachedStart) items.push({ kind: 'start', key: 'start' })
  const calls = (Array.isArray(room.calls) ? room.calls : [])
    .filter((item) => item && item.endedAt)
    .sort((a, b) => a.endedAt - b.endedAt)
    .filter((item) => room.reachedStart || !shown[0] || item.endedAt >= shown[0].at)
  let nextCall = 0
  const shots = [...(extra.shots || [])].sort((a, b) => a.at - b.at)
  let nextShot = 0
  const shotLine = (shot: { key: string; at: number }): Row => ({
    kind: 'line',
    key: 'shot-' + shot.key + '-' + shot.at,
    danger: true,
    text: t('{name} took a screenshot · {time}', {
      name: room.members.get(shot.key)?.me ? t('You') : nameOf(room, shot.key),
      time: timeOf(shot.at)
    })
  })
  const closeGroup = () => {
    if (group) group.last = true
    group = null
  }
  for (const message of shown) {
    while (nextShot < shots.length && shots[nextShot].at <= message.at) {
      closeGroup()
      items.push(shotLine(shots[nextShot++]))
    }
    while (nextCall < calls.length && calls[nextCall].endedAt <= message.at) {
      closeGroup()
      items.push({ kind: 'call', key: 'call-' + calls[nextCall].id, call: calls[nextCall++] })
    }
    if (!previous || !sameDay(previous.at, message.at)) {
      closeGroup()
      items.push({ kind: 'day', key: 'day-' + message.id, label: dayLabel(message.at) })
    }
    if (joined && !joinedShown && message.at >= joined) {
      joinedShown = true
      closeGroup()
      items.push({
        kind: 'joined',
        key: 'joined',
        text: t('You joined · {day}, {time}', { day: dayLabel(joined), time: timeOf(joined) })
      })
    }
    if (message.id === room.newFrom) {
      closeGroup()
      items.push({ kind: 'new', key: 'new' })
    }
    const who = () => authorOf(room, message).name || t('Someone')
    if (message.left) {
      closeGroup()
      items.push({
        kind: 'line',
        key: message.id,
        text: t('{name} left · {time}', { name: who(), time: timeOf(message.at) })
      })
      previous = message
      continue
    }
    if (message.renamed !== undefined) {
      closeGroup()
      items.push({
        kind: 'line',
        key: message.id,
        text: t('{name} renamed the room to {room} · {time}', {
          name: who(),
          room: message.renamed,
          time: timeOf(message.at)
        })
      })
      previous = message
      continue
    }
    if (message.pictured !== undefined) {
      closeGroup()
      const words = { name: who(), time: timeOf(message.at) }
      items.push({
        kind: 'line',
        key: message.id,
        text:
          message.pictured === 'removed'
            ? t('{name} removed the room’s picture · {time}', words)
            : t('{name} changed the room’s picture · {time}', words)
      })
      previous = message
      continue
    }
    if (message.meeting) {
      closeGroup()
      items.push({ kind: 'meeting', key: message.id, message })
      previous = message
      continue
    }
    // 1.0.21: times proposed for a meeting, drawn from the proposal's own signed record
    if (message.proposal && typeof message.proposal.id === 'string' && !message.deleted) {
      closeGroup()
      items.push({ kind: 'proposal', key: message.id, message })
      previous = message
      continue
    }
    const starts = !group || startsGroup(previous, message)
    if (starts) closeGroup()
    const row: Extract<Row, { kind: 'message' }> = {
      kind: 'message',
      key: message.id,
      message,
      first: starts,
      last: false,
      newestMine: message === myNewest
    }
    items.push(row)
    group = row
    previous = message
  }
  while (nextCall < calls.length) {
    closeGroup()
    items.push({ kind: 'call', key: 'call-' + calls[nextCall].id, call: calls[nextCall++] })
  }
  while (nextShot < shots.length) {
    closeGroup()
    items.push(shotLine(shots[nextShot++]))
  }
  // your sends on their way: texts as your newest messages ("Sending…"), files with their progress
  for (const job of extra.files) {
    closeGroup()
    items.push({ kind: 'files', key: job.ref, job })
  }
  for (const item of extra.texts) {
    const message = {
      id: item.ref,
      from: '',
      mine: true,
      at: item.at,
      text: item.text,
      pending: true,
      failed: item.failed,
      ...item.extras,
      item
    }
    const starts = !group || !(group.message.mine && message.at - group.message.at < 5 * 60 * 1000)
    if (starts) closeGroup()
    const row: Extract<Row, { kind: 'message' }> = {
      kind: 'message',
      key: item.ref,
      message,
      first: starts,
      last: false,
      newestMine: false
    }
    items.push(row)
    group = row
  }
  closeGroup()
  // each bubble's look, once the rows (first, last, newest of yours) are settled
  const byId = new Map(room.history.map((message) => [message.id, message]))
  for (const item of items) {
    if (item.kind === 'message') item.look = lookOf(room, item.message, item.newestMine, byId)
  }
  const typing = typingText(room)
  if (typing) items.push({ kind: 'typing', key: 'typing', text: typing })
  if (shown.length === 0 && extra.texts.length === 0 && extra.files.length === 0) {
    items.push(
      room.refused
        ? {
            kind: 'empty',
            key: 'empty',
            // a room that couldn't open here isn't one that said no (P21)
            title: room.broken
              ? t('This room couldn’t open on this device')
              : t('This room didn’t let this device in'),
            text: room.broken
              ? t(
                  'Capy tries again the next time it starts. Your other devices keep what they had of it.'
                )
              : t(
                  'Its owner or an admin keeps you out. Your other devices keep what they had of it.'
                )
          }
        : room.syncing && room.waiting
          ? {
              kind: 'empty',
              key: 'empty',
              title: t('Waiting for a member to let this device in…'),
              text: t('It opens here once a member who is online lets this phone in.')
            }
          : room.syncing && room.here
            ? {
                kind: 'empty',
                key: 'empty',
                title: t('Opening this room…'),
                text: t('What this phone has of it shows in a moment, then what’s new.')
              }
            : room.syncing
              ? {
                  kind: 'empty',
                  key: 'empty',
                  title: t('Bringing this room over'),
                  text: t(
                    'It comes from your other devices, with its whole history, as soon as someone in it is online.'
                  )
                }
              : {
                  kind: 'empty',
                  key: 'empty',
                  title: t('No messages yet'),
                  text: room.secure
                    ? t(
                        'Send the invite to the one you’re meeting. It works for an hour, and only while there’s a place.'
                      )
                    : t('Share the agenda, or copy the invite and bring people in.')
                }
    )
  }
  return items
}

export function Typing({ text }: { text: string }) {
  const theme = useTheme()
  return (
    <View
      accessibilityLiveRegion='none'
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, marginStart: 40 }}
    >
      <View
        style={{
          flexDirection: 'row',
          gap: 3,
          paddingVertical: 8,
          paddingHorizontal: 10,
          borderRadius: 14,
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: theme.border
        }}
      >
        {[0, 1, 2].map((i) => (
          <View
            key={i}
            style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.text3 }}
          />
        ))}
      </View>
      <T size={13} color={theme.text3}>
        {text}
      </T>
    </View>
  )
}

export function DayPill({ label }: { label: string }) {
  const theme = useTheme()
  return (
    <View
      accessibilityRole='header'
      style={{
        alignSelf: 'center',
        paddingVertical: 4,
        paddingHorizontal: 12,
        borderRadius: 999,
        backgroundColor: theme.surface2,
        marginVertical: 6
      }}
    >
      <T size={12} weight={600} color={theme.text3}>
        {label}
      </T>
    </View>
  )
}

export function SysLine({ text, color }: { text: string; color?: string }) {
  const theme = useTheme()
  return (
    <T
      size={12}
      color={color ?? theme.text4}
      align='center'
      style={{ marginVertical: 2, alignSelf: 'center' }}
    >
      {text}
    </T>
  )
}

// A line with a word in the middle: NEW MESSAGES, a thread's "2 replies"
export function Divider({ text, color }: { text: string; color?: string }) {
  const theme = useTheme()
  return (
    <View
      accessibilityRole='text'
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8 }}
    >
      <View style={{ flex: 1, height: 1, backgroundColor: color ?? theme.border }} />
      <T
        size={12}
        weight={color ? 700 : 400}
        color={color ?? theme.text4}
        style={color ? { letterSpacing: 0.6 } : undefined}
      >
        {text}
      </T>
      <View style={{ flex: 1, height: 1, backgroundColor: color ?? theme.border }} />
    </View>
  )
}

type Props = RowActions & {
  room: Room
  selected: string | null
  jumpTo: string | null // a message to show and light (the route's messageId)
  onJumped: () => void
  onMissing?: () => void // the message jumped to isn't in the room (the start reached, or no page came)
  toNewest?: number // goes up by one when the list must show its newest message (a reply was chosen)
  header?: ReactNode // under the newest message (the inverted list's top)
}

type Layouts = Map<string, { y: number; h: number }>

// The list's cells (FlatList's CellRendererComponent, a View as its own): each one mounted says
// where its row is in the content, so a jump knows where a row is from the rows themselves
function cellOf(layouts: Layouts) {
  return function Cell({
    cellKey,
    index,
    item,
    onLayout,
    children,
    ...rest
  }: {
    cellKey: string
    index: number
    item: Row
    onLayout?: (event: LayoutChangeEvent) => void
    children?: ReactNode
  } & ViewProps) {
    useEffect(() => () => void layouts.delete(cellKey), [cellKey])
    return (
      <View
        {...rest}
        onLayout={(event) => {
          const { y, height } = event.nativeEvent.layout
          layouts.set(cellKey, { y, h: height })
          onLayout?.(event)
        }}
      >
        {children}
      </View>
    )
  }
}

const ease = Easing.bezier(...EASE)

export function MessageList(props: Props) {
  const { room, selected, jumpTo, onJumped, toNewest } = props
  const theme = useTheme()
  perf.useUpdates('MessageList')
  frames.count('MessageList')
  const focused = useIsFocused()
  const list = useRef<FlatList<Row>>(null)
  const [flash, setFlash] = useState<{ id: string; seq: number } | null>(null)
  const [away, setAway] = useState(false) // scrolled up from the newest
  const texts = pendingTexts.use(room.id)
  const fileJobs = jobs.use(room.id)
  const roomShots = shots.use(room.id)
  const keptIds = kept.use(room.id) // your sends no blind peer holds yet: "Sending…" (0.0.4 item 9)
  const held = swiping.use() // a message swiped to reply: the list holds still (0.0.4 item 1)
  const nearBottom = useRef(true)
  const listHeight = useRef(0)
  const offset = useRef(0) // where the list is (its last scroll event)
  const contentLength = useRef(0)
  const layouts = useRef<Layouts>(new Map()).current
  const Cell = useMemo(() => cellOf(layouts), [layouts])
  const viewableAt = useRef<number[]>([]) // the rows showing at least 10 %
  const fullyAt = useRef<number[]>([]) // and whole
  const latest = useRef(props)
  latest.current = props

  const rows = useMemo(
    () =>
      rowsOf(room, {
        texts: pendingOf(room.id),
        files: jobsOf(room.id),
        shots: roomShots
      }).reverse(),
    // the room is mutable: its revision says it changed
    [room, room.rev, texts, fileJobs, roomShots, keptIds]
  )
  const keys = useRef<string[]>([])
  keys.current = useMemo(() => rows.map((row) => row.key), [rows])
  const threads = useMemo(() => threadsOf(room), [room, room.rev])

  // A jump (lib/jump.ts, run by parts/jumper.ts): the list's cover (out while a far jump moves it),
  // the glow on the message it lands on, and the spinner in the Jump to latest button while it looks
  // for a message (pages loading, a far row): after 300 ms, then 500 ms at least
  const opening = useRef<boolean | null>(null)
  if (opening.current === null) {
    // the room opens at a message it has: the list starts out and comes in on it
    opening.current =
      !!jumpTo && rows.some((row) => row.kind === 'message' && row.message.id === jumpTo)
  }
  const cover = useRef(new Animated.Value(opening.current ? 0 : 1)).current
  const [layered, setLayered] = useState(false)
  const [busy, setBusy] = useState(false)
  const work = useRef<{
    since: number
    shownAt: number
    timer: ReturnType<typeof setTimeout> | null
  }>({ since: 0, shownAt: 0, timer: null })
  const working = useCallback((on: boolean) => {
    const state = work.current
    if (on) {
      if (state.since) return
      state.since = Date.now()
      if (state.timer) clearTimeout(state.timer)
      state.timer = null
      if (state.shownAt) return // still showing from the look before: it stays
      state.timer = setTimeout(() => {
        state.timer = null
        state.shownAt = Date.now()
        setBusy(true)
        AccessibilityInfo.announceForAccessibility(t('Loading…'))
      }, SLOT.delay)
      return
    }
    if (!state.since) return
    state.since = 0
    if (state.timer) clearTimeout(state.timer)
    state.timer = null
    if (!state.shownAt) return
    state.timer = setTimeout(
      () => {
        state.timer = null
        state.shownAt = 0
        setBusy(false)
      },
      spinnerWait(state.shownAt, Date.now())
    )
  }, [])
  const flashSeq = useRef(0)
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const glow = useCallback((id: string) => {
    const seq = ++flashSeq.current
    setFlash({ id, seq })
    if (flashTimer.current) clearTimeout(flashTimer.current)
    flashTimer.current = setTimeout(
      () => setFlash((now) => (now && now.seq === seq ? null : now)),
      glowTotal(isCalm())
    )
  }, [])
  const jumper = useRef<Jumper | null>(null)
  if (!jumper.current) {
    jumper.current = createJumper({
      list: () => list.current,
      keys: () => keys.current,
      height: () => listHeight.current,
      content: () => contentLength.current,
      offset: () => offset.current,
      cells: () => layouts,
      viewable: () => viewableAt.current,
      fully: () => fullyAt.current,
      calm: isCalm,
      cover,
      glow,
      working,
      covering: setLayered
    })
  }
  useEffect(() => {
    followCalm()
    const state = work.current
    return () => {
      jumper.current?.stop()
      if (state.timer) clearTimeout(state.timer)
      if (flashTimer.current) clearTimeout(flashTimer.current)
    }
  }, [])

  // Read: the room is on screen, the app in front, and the newest message showing
  const maybeRead = useCallback(() => {
    if (!focused || !nearBottom.current || AppState.currentState !== 'active') return
    markRead(room)
  }, [focused, room])
  useEffect(() => {
    maybeRead()
  }, [maybeRead, room.rev])
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state === 'active' && maybeRead())
    return () => sub.remove()
  }, [maybeRead])

  // A message to jump to: page back until it's loaded (the spinner in the slot meanwhile; the
  // start reached, or a page that never came, ends it with a line), then the jump (parts/jumper.ts)
  const seek = useRef<{ id: string; failed: number } | null>(null)
  const stopSeek = () => {
    if (!seek.current) return
    seek.current = null
    working(false)
    latest.current.onJumped()
  }
  useEffect(() => {
    if (!jumpTo) return
    const opened = opening.current
    opening.current = false
    const index = rows.findIndex((row) => row.kind === 'message' && row.message.id === jumpTo)
    if (index === -1) {
      const known = room.history.find((message) => message.id === jumpTo)
      if (known && !inMainChat(known) && known.thread) {
        seek.current = null
        working(false)
        onJumped()
        props.onOpenThread(known.thread)
        return
      }
      if (!seek.current || seek.current.id !== jumpTo) {
        jumper.current?.cancel() // a jump on its way stops: this one takes over
        seek.current = { id: jumpTo, failed: room.olderFailed }
      }
      if (
        room.reachedStart ||
        room.history.length === 0 ||
        room.olderFailed > seek.current.failed
      ) {
        seek.current = null
        working(false)
        onJumped()
        props.onMissing?.()
        return
      }
      working(true)
      askOlder(room)
      return
    }
    seek.current = null
    onJumped()
    jumper.current?.toMessage(jumpTo, !!opened)
  }, [jumpTo, rows])

  // A reply was chosen (a swipe or Reply): a jump on its way stops first, and the look for its
  // message with it, as a finger or Jump to latest stops them (parts/jumper.ts); then the list goes
  // to the newest message, where the composer is, and keeps it there when the keyboard comes up
  // (nearBottom makes onLayout follow it). The scroll's own event then finds nearBottom already set,
  // so "Jump to latest" goes and the room is read here
  useEffect(() => {
    if (!toNewest) return
    stopSeek()
    jumper.current?.cancel()
    nearBottom.current = true
    setAway(false)
    list.current?.scrollToOffset({ offset: 0, animated: false })
    maybeRead()
  }, [toNewest])

  // What's on screen: the worker downloads and measures only the files someone looks at
  const viewable = useRef((info: { viewableItems: ViewToken[] }) => {
    const ids = info.viewableItems
      .map((token) => token.item as Row)
      .filter(
        (row) =>
          row.kind === 'message' &&
          !row.message.pending &&
          (row.message.clip || (Array.isArray(row.message.files) && row.message.files.length > 0))
      )
      .map((row) => (row as Extract<Row, { kind: 'message' }>).message.id)
    setOnScreen(roomIdRef.current, ids)
  }).current
  const roomIdRef = useRef(room.id)
  roomIdRef.current = room.id
  useEffect(() => () => setOnScreen(room.id, []), [room.id])
  // ...and, for a jump, which rows show (at least 10 %: rows per screen, how far a row is) and which
  // show whole (nothing to move for those)
  const indexesOf = (info: { viewableItems: ViewToken[] }) =>
    info.viewableItems.map((token) => token.index).filter((index) => typeof index === 'number')
  const pairs = useRef<ViewabilityConfigCallbackPairs>([
    {
      viewabilityConfig: { itemVisiblePercentThreshold: 10 },
      onViewableItemsChanged: (info) => {
        viewableAt.current = indexesOf(info)
        viewable(info)
      }
    },
    {
      viewabilityConfig: { itemVisiblePercentThreshold: 100 },
      onViewableItemsChanged: (info) => {
        fullyAt.current = indexesOf(info)
      }
    }
  ]).current

  // The Jump to latest button's slot: the chevron while you're up the list, the spinner while a
  // jump looks for its message; it fades in and out, and the two cross-fade
  const slotOn = away || busy
  const slotFade = useRef(new Animated.Value(0)).current
  const spin = useRef(new Animated.Value(0)).current
  const [slotShown, setSlotShown] = useState(false)
  const slotShownRef = useRef(false)
  useEffect(() => {
    if (slotOn) {
      if (!slotShownRef.current) spin.setValue(busy ? 1 : 0) // appearing: its face at once
      slotShownRef.current = true
      setSlotShown(true)
      Animated.timing(slotFade, {
        toValue: 1,
        duration: busy && !away ? SLOT.appear : SLOT.fade,
        easing: ease,
        useNativeDriver: true
      }).start()
      return
    }
    Animated.timing(slotFade, {
      toValue: 0,
      duration: SLOT.fade,
      easing: ease,
      useNativeDriver: true
    }).start(({ finished }) => {
      if (!finished) return
      slotShownRef.current = false
      setSlotShown(false)
    })
  }, [slotOn])
  useEffect(() => {
    if (!slotShownRef.current) return
    Animated.timing(spin, {
      toValue: busy ? 1 : 0,
      duration: SLOT.cross,
      easing: ease,
      useNativeDriver: true
    }).start()
  }, [busy])
  const toLatest = () => {
    stopSeek()
    jumper.current?.toLatest()
  }

  const renderItem = ({ item }: { item: Row }) => {
    switch (item.kind) {
      case 'start':
        return <SysLine text={t('This is the start of {room}.', { room: room.name || '' })} />
      case 'day':
        return <DayPill label={item.label} />
      case 'joined':
        return <SysLine text={item.text} />
      case 'line':
        return <SysLine text={item.text} color={item.danger ? theme.danger : undefined} />
      case 'new':
        return <Divider text={t('NEW MESSAGES')} color={theme.accent} />
      case 'meeting':
        return <MeetingCard roomId={room.id} message={item.message} />
      case 'proposal':
        return <ProposalCard roomId={room.id} message={item.message} />
      case 'call':
        return <CallCards roomId={room.id} call={item.call} />
      case 'files':
        return <PendingFiles job={item.job} />
      case 'typing':
        return <Typing text={item.text} />
      case 'empty':
        return (
          <View style={{ paddingVertical: 40 }}>
            <EmptyState title={item.title} text={item.text} />
          </View>
        )
      case 'message':
        return (
          <MessageRow
            room={room}
            look={item.look ?? ''}
            message={item.message}
            first={item.first}
            last={item.last}
            newestMine={item.newestMine}
            selected={selected === item.message.id}
            flash={flash && flash.id === item.message.id ? flash.seq : 0}
            thread={threads.get(item.message.id) || null}
            onLongPress={props.onLongPress}
            onReply={props.onReply}
            onOpenThread={props.onOpenThread}
            onJump={props.onJump}
            onWho={props.onWho}
            onOpenMedia={props.onOpenMedia}
            onToast={props.onToast}
          />
        )
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <Animated.View style={{ flex: 1, opacity: cover }} renderToHardwareTextureAndroid={layered}>
        <FlatList
          ref={list}
          inverted
          scrollEnabled={!held}
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={renderItem}
          CellRendererComponent={Cell}
          contentContainerStyle={{
            paddingHorizontal: 12,
            paddingTop: 8,
            paddingBottom: 10,
            gap: 6
          }}
          keyboardDismissMode='interactive'
          keyboardShouldPersistTaps='handled'
          onEndReached={() => askOlder(room)}
          onEndReachedThreshold={0.6}
          maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 80 }}
          viewabilityConfigCallbackPairs={pairs}
          ListHeaderComponent={props.header ? () => <>{props.header}</> : undefined}
          // the composer grew or shrank (a long text sent, the keyboard): the list takes the space at
          // once, its newest message kept just above the composer when it was showing (0.0.4 item 4)
          onLayout={(event) => {
            const height = Math.round(event.nativeEvent.layout.height)
            if (height === listHeight.current) return
            const first = listHeight.current === 0
            listHeight.current = height
            if (!first && nearBottom.current) {
              list.current?.scrollToOffset({ offset: 0, animated: false })
            }
          }}
          onContentSizeChange={(_, height) => {
            contentLength.current = height
          }}
          onScroll={(event) => {
            offset.current = event.nativeEvent.contentOffset.y
            const near = event.nativeEvent.contentOffset.y < 80
            if (near !== nearBottom.current) {
              nearBottom.current = near
              setAway(!near)
              if (near) maybeRead()
            }
          }}
          scrollEventThrottle={64}
          // a finger on the list stops a jump where it is (and the look for its message)
          onScrollBeginDrag={() => {
            stopSeek()
            jumper.current?.cancel(true)
          }}
          onMomentumScrollEnd={(event) => jumper.current?.landed(event.nativeEvent.contentOffset.y)}
        />
      </Animated.View>
      {slotShown ? (
        <Animated.View
          pointerEvents={slotOn && !busy ? 'auto' : 'none'}
          style={{
            position: 'absolute',
            end: 14,
            bottom: 12,
            width: 40,
            height: 40,
            opacity: slotFade
          }}
        >
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={busy ? t('Loading…') : t('Jump to latest')}
            accessibilityState={{ busy, disabled: busy }}
            disabled={busy}
            onPress={toLatest}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.surface2,
              borderWidth: 1,
              borderColor: theme.borderStrong
            }}
          >
            <Animated.View
              style={{
                position: 'absolute',
                opacity: spin.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })
              }}
            >
              <Icon name='chev-d' size={20} color={theme.text} />
            </Animated.View>
            <Animated.View style={{ position: 'absolute', opacity: spin }}>
              <ActivityIndicator
                size='small'
                color={theme.accent}
                animating={busy}
                hidesWhenStopped={false}
              />
            </Animated.View>
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  )
}
