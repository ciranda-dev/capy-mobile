import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AccessibilityInfo,
  Animated,
  AppState,
  FlatList,
  View,
  type LayoutChangeEvent,
  type FlatListProps,
  type ViewProps,
  type ListViewToken
} from 'react-native'
import { useIsFocused } from '@react-navigation/native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import {
  askOlder,
  inMainChat,
  markRead,
  roomTitle,
  threadsOf,
  type Room
} from '../../../store/rooms'
import { EmptyState } from '../../../ui'
import { CallCards } from '../../call'
import { MeetingCard, ProposalCard } from '../../meetings'
import { pending as pendingTexts, pendingOf } from '../lib/sends'
import { jobs, jobsOf, setOnScreen } from '../lib/files'
import { kept } from '../lib/kept'
import { swiping } from '../lib/compose'
import { shots } from '../lib/screenshots'
import { SLOT, glowTotal, spinnerWait } from '../lib/jump'
import { followCalm, isCalm } from '../lib/calm'
import { MessageRow, type RowActions } from './Bubble'
import { createJumper, type Jumper } from './jumper'
import { PendingFiles } from './PendingFiles'
import { rowsOf, type Row } from './rows'
import { DayPill, Divider, PeopleLine, SysLine, Typing } from './Lines'
import { LatestButton, useLatestSlot } from './LatestButton'
import * as perf from '../../../lib/perf'
import * as frames from '../../../lib/frames'

type Props = RowActions & {
  room: Room
  selected: string | null
  jumpTo: string | null
  onJumped: () => void
  onMissing?: () => void
  toNewest?: number
  header?: ReactNode
}

type Layouts = Map<string, { y: number; h: number }>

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

export function MessageList(props: Props) {
  const { room, selected, jumpTo, onJumped, toNewest } = props
  const theme = useTheme()
  perf.useUpdates('MessageList')
  frames.count('MessageList')
  const focused = useIsFocused()
  const list = useRef<FlatList<Row>>(null)
  const [flash, setFlash] = useState<{ id: string; seq: number } | null>(null)
  const [away, setAway] = useState(false)
  const texts = pendingTexts.use(room.id)
  const fileJobs = jobs.use(room.id)
  const roomShots = shots.use(room.id)
  const keptIds = kept.use(room.id)
  const held = swiping.use()
  const nearBottom = useRef(true)
  const listHeight = useRef(0)
  const offset = useRef(0)
  const contentLength = useRef(0)
  const layouts = useRef<Layouts>(new Map()).current
  const Cell = useMemo(() => cellOf(layouts), [layouts])
  const viewableAt = useRef<number[]>([])
  const fullyAt = useRef<number[]>([])
  const latest = useRef(props)
  latest.current = props

  const rows = useMemo(
    () =>
      rowsOf(room, {
        texts: pendingOf(room.id),
        files: jobsOf(room.id),
        shots: roomShots
      }).reverse(),
    [room, room.rev, texts, fileJobs, roomShots, keptIds]
  )
  const keys = useRef<string[]>([])
  keys.current = useMemo(() => rows.map((row) => row.key), [rows])
  const threads = useMemo(() => threadsOf(room), [room, room.rev])

  const opening = useRef<boolean | null>(null)
  if (opening.current === null) {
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
      state.since = performance.now()
      if (state.timer) clearTimeout(state.timer)
      state.timer = null
      if (state.shownAt) return
      state.timer = setTimeout(() => {
        state.timer = null
        state.shownAt = performance.now()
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
      spinnerWait(state.shownAt, performance.now())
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
        jumper.current?.cancel()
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

  useEffect(() => {
    if (!toNewest) return
    stopSeek()
    jumper.current?.cancel()
    nearBottom.current = true
    setAway(false)
    list.current?.scrollToOffset({ offset: 0, animated: false })
    maybeRead()
  }, [toNewest])

  const viewable = useRef((info: { viewableItems: ListViewToken[] }) => {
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
  const indexesOf = (info: { viewableItems: ListViewToken[] }) =>
    info.viewableItems.map((token) => token.index).filter((index) => typeof index === 'number')
  const pairs = useRef<NonNullable<FlatListProps<Row>['viewabilityConfigCallbackPairs']>>([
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

  const slot = useLatestSlot(away, busy)
  const toLatest = () => {
    stopSeek()
    jumper.current?.toLatest()
  }

  const renderItem = ({ item }: { item: Row }) => {
    switch (item.kind) {
      case 'start':
        return <SysLine text={t('This is the start of {room}.', { room: roomTitle(room) })} />
      case 'day':
        return <DayPill label={item.label} />
      case 'joined':
        return <SysLine text={item.text} />
      case 'line':
        return <SysLine text={item.text} color={item.danger ? theme.danger : undefined} />
      case 'people':
        return <PeopleLine room={room} people={item.people} words={item.words} />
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
          onScrollBeginDrag={() => {
            stopSeek()
            jumper.current?.cancel(true)
          }}
          onMomentumScrollEnd={(event) => jumper.current?.landed(event.nativeEvent.contentOffset.y)}
        />
      </Animated.View>
      <LatestButton slot={slot} onPress={toLatest} />
    </View>
  )
}
