import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Pressable,
  View
} from 'react-native'
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { isBlocked, roomTitle, startsGroup, threadsOf, useRoom, onEvent } from '../../store/rooms'
import { setThreadRead } from '../../store/roomPrefs'
import { Icon, Screen, T, TopBar } from '../../ui'
import { MessageRow } from './parts/Bubble'
import { lookOf } from './parts/bubbleLook'
import { Composer } from './parts/Composer'
import { ActionsSheet } from './parts/ActionsSheet'
import { WhoReacted } from './parts/Reactions'
import { Viewer, type ViewerItem } from './parts/Viewer'
import { Divider } from './parts/Lines'
import { PendingFiles } from './parts/PendingFiles'
import { Toast, useToast } from './parts/Toast'
import { TranslatePick } from './parts/TranslatePick'
import { Backdrop, refusalOf } from './ChatScreen'
import { findMessage } from './parts/Quote'
import { editMessage, replyTo, swiping } from './lib/compose'
import { roomIdOf } from './lib/dev'
import { pending as pendingTexts, pendingOf } from './lib/sends'
import { jobs, jobsOf } from './lib/files'
import { kept } from './lib/kept'
import { useKeyboardLift } from '../../ui/keyboard'

const END_SLACK = 80

type Row =
  | { kind: 'message'; key: string; message: any; first: boolean; last: boolean }
  | { kind: 'divider'; key: string; text: string }
  | { kind: 'note'; key: string; text: string }
  | { kind: 'files'; key: string; job: any }

export function ThreadScreen() {
  const keyboardInset = useKeyboardLift()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const route = useRoute<any>()
  const roomId = roomIdOf(route.params?.roomId)
  const rootId: string = String(route.params?.id || '')
  const room = useRoom(roomId)
  const toast = useToast()
  const show = toast.show
  const [also, setAlso] = useState(false)
  const [selected, setSelected] = useState<any | null>(null)
  const [who, setWho] = useState<{ id: string; emoji: string | null } | null>(null)
  const [viewer, setViewer] = useState<{ items: ViewerItem[]; at: number } | null>(null)
  const [keyboard, setKeyboard] = useState(false)
  const texts = pendingTexts.use(roomId)
  const fileJobs = jobs.use(roomId)
  kept.use(roomId)
  const held = swiping.use()
  const list = useRef<FlatList<any>>(null)
  const atEnd = useRef(true)
  const toEnd = useRef(false)
  const listHeight = useRef(0)

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setKeyboard(true)
    )
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboard(false)
    )
    // iOS animates the keyboard's padding over several frames, so onLayout's scroll stops a keyboard short
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      if (!atEnd.current) return
      const native = list.current?.getNativeScrollRef() as any
      native?.scrollToEnd({ animated: true })
    })
    return () => {
      show.remove()
      hide.remove()
      shown.remove()
    }
  }, [])

  useEffect(
    () =>
      onEvent((event) => {
        if (event.type === 'gone' && event.roomId === roomId) {
          if (navigation.canGoBack()) navigation.goBack()
        } else if (event.type === 'error' && (!event.roomId || event.roomId === roomId)) {
          const words = refusalOf(event.request, event.message)
          if (words) show(words)
        }
      }),
    [roomId, navigation, show]
  )

  const thread = room ? threadsOf(room).get(rootId) : undefined
  const count = thread?.replies.length || 0
  const rows = useMemo<Row[]>(() => {
    if (!room) return []
    const root = findMessage(room, rootId)
    if (!root) {
      return [{ kind: 'note', key: 'none', text: t('This message isn’t on this device yet.') }]
    }
    const out: Row[] = [{ kind: 'message', key: root.id, message: root, first: true, last: true }]
    out.push({
      kind: 'divider',
      key: 'divider',
      text:
        count === 0
          ? t('No replies yet')
          : count === 1
            ? t('1 reply')
            : t('{count} replies', { count })
    })
    const replies = room.history.filter(
      (message) => message.thread === rootId && !isBlocked(room, message)
    )
    let previous: any = null
    let group: Extract<Row, { kind: 'message' }> | null = null
    for (const reply of replies) {
      const starts = !group || startsGroup(previous, reply)
      if (starts && group) group.last = true
      const row: Extract<Row, { kind: 'message' }> = {
        kind: 'message',
        key: reply.id,
        message: reply,
        first: starts,
        last: false
      }
      out.push(row)
      group = row
      previous = reply
    }
    for (const job of jobsOf(roomId, rootId)) {
      if (group) group.last = true
      group = null
      out.push({ kind: 'files', key: job.ref, job })
    }
    for (const item of pendingOf(roomId, rootId)) {
      if (group) group.last = true
      const row: Extract<Row, { kind: 'message' }> = {
        kind: 'message',
        key: item.ref,
        message: {
          id: item.ref,
          from: '',
          mine: true,
          at: item.at,
          text: item.text,
          pending: true,
          failed: item.failed,
          ...item.extras,
          item
        },
        first: !group?.message.mine,
        last: false
      }
      out.push(row)
      group = row
    }
    if (group) group.last = true
    if (replies.length === 0) {
      out.push({
        kind: 'note',
        key: 'first',
        text: t(
          'Write the first reply. Only the thread sees it, unless you also send it to the room.'
        )
      })
    }
    return out
  }, [room, room?.rev, rootId, count, texts, fileJobs, roomId])

  const read = useCallback(() => {
    if (!room || !thread || AppState.currentState !== 'active') return
    const newest = thread.replies[thread.replies.length - 1]
    if (newest) setThreadRead(room, rootId, newest.id)
  }, [room, thread, rootId])
  useFocusEffect(read)
  useEffect(read, [read, room?.rev])

  const onReply = useCallback(
    (message: any) => {
      setSelected(null)
      replyTo(roomId, message, rootId)
      toEnd.current = true
      atEnd.current = true
      list.current?.scrollToEnd({ animated: false })
    },
    [roomId, rootId]
  )
  const onEdit = useCallback(
    (message: any) => {
      setSelected(null)
      editMessage(roomId, message, rootId)
    },
    [roomId, rootId]
  )
  const onLongPress = useCallback((message: any) => {
    Keyboard.dismiss()
    setSelected(message)
  }, [])
  const noop = useCallback(() => {}, [])
  const onWho = useCallback((id: string, emoji: string | null) => setWho({ id, emoji }), [])
  const onOpenMedia = useCallback((items: ViewerItem[], at: number) => setViewer({ items, at }), [])

  if (!room || room.name === null) return <Screen>{null}</Screen>

  const subtitle =
    (count === 1 ? t('1 reply') : t('{count} replies', { count })) +
    ' · ' +
    t('in {room}', { room: roomTitle(room) })

  return (
    <Screen edges={['top']}>
      <TopBar
        back={roomTitle(room)}
        title={t('Thread')}
        subtitle={count > 0 ? subtitle : t('in {room}', { room: roomTitle(room) })}
      />
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: theme.bg, paddingBottom: keyboardInset }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={{ flex: 1, overflow: 'hidden' }}>
          <Backdrop />
          <FlatList
            ref={list}
            data={rows}
            scrollEnabled={!held}
            onScroll={(event) => {
              const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent
              atEnd.current =
                toEnd.current ||
                contentOffset.y + layoutMeasurement.height >= contentSize.height - END_SLACK
            }}
            onScrollBeginDrag={() => {
              toEnd.current = false
            }}
            onContentSizeChange={() => {
              if (toEnd.current) list.current?.scrollToEnd({ animated: false })
            }}
            scrollEventThrottle={64}
            onLayout={(event) => {
              const height = Math.round(event.nativeEvent.layout.height)
              if (height === listHeight.current) return
              const first = listHeight.current === 0
              listHeight.current = height
              if (!first && atEnd.current) list.current?.scrollToEnd({ animated: false })
            }}
            keyExtractor={(row) => row.key}
            contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 10, gap: 6 }}
            keyboardDismissMode='interactive'
            keyboardShouldPersistTaps='handled'
            renderItem={({ item }) =>
              item.kind === 'divider' ? (
                <Divider text={item.text} />
              ) : item.kind === 'note' ? (
                <T
                  size={13}
                  faint
                  align='center'
                  style={{ paddingVertical: 12, paddingHorizontal: 20 }}
                >
                  {item.text}
                </T>
              ) : item.kind === 'files' ? (
                <PendingFiles job={item.job} />
              ) : (
                <MessageRow
                  room={room}
                  look={lookOf(room, item.message, false)}
                  message={item.message}
                  first={item.first}
                  last={item.last}
                  newestMine={false}
                  selected={selected?.id === item.message.id}
                  flash={0}
                  thread={null}
                  inThread
                  onLongPress={onLongPress}
                  onReply={onReply}
                  onOpenThread={noop}
                  onJump={noop}
                  onWho={onWho}
                  onOpenMedia={onOpenMedia}
                  onToast={show}
                />
              )
            }
          />
          <Toast text={toast.text} />
        </View>
        <View style={{ backgroundColor: theme.bg, paddingBottom: keyboard ? 0 : insets.bottom }}>
          {room.banned || room.chatMuted || room.direct?.waiting ? (
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: 16 }}>
              <Icon
                name={room.banned ? 'x' : room.chatMuted ? 'mic-off' : 'clock'}
                size={18}
                color={theme.text3}
              />
              <T size={14} muted style={{ flex: 1 }}>
                {room.banned
                  ? t('You were removed from this room. You can still read what was said here.')
                  : room.chatMuted
                    ? t(
                        'You’re muted in this room. You can still read it, and write again once you’re unmuted.'
                      )
                    : t('Wait for them to reply. They got your message as a request.')}
              </T>
            </View>
          ) : (
            <>
              <Pressable
                accessibilityRole='checkbox'
                accessibilityState={{ checked: also }}
                onPress={() => setAlso((on) => !on)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingTop: 8,
                  paddingHorizontal: 16,
                  minHeight: 44
                }}
              >
                <View
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: theme.ios ? 12 : 6,
                    borderWidth: 2,
                    borderColor: also ? theme.accent : theme.borderMuted,
                    backgroundColor: also ? theme.accent : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  {also ? (
                    <Icon name='check' size={16} color={theme.onAccent} strokeWidth={2.4} />
                  ) : null}
                </View>
                <T size={14} muted>
                  {t('Also send to the room')}
                </T>
              </Pressable>
              <Composer room={room} thread={rootId} also={also} onToast={toast.show} />
            </>
          )}
        </View>
      </KeyboardAvoidingView>
      {selected ? (
        <ActionsSheet
          room={room}
          message={selected}
          inThread
          onClose={() => setSelected(null)}
          onReply={onReply}
          onEdit={onEdit}
          onOpenThread={noop}
          onWho={onWho}
          onToast={toast.show}
        />
      ) : null}
      {who ? (
        <WhoReacted room={room} messageId={who.id} emoji={who.emoji} onClose={() => setWho(null)} />
      ) : null}
      <TranslatePick room={room} />
      {viewer ? (
        <Viewer items={viewer.items} at={viewer.at} onClose={() => setViewer(null)} />
      ) : null}
    </Screen>
  )
}
