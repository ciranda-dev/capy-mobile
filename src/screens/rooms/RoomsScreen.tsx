// B1 · Rooms, the Rooms tab's root (the desktop's sidebar, chat/sidebar.js): your avatar (your
// status), the privacy screen's eye (iOS; Android has it in Settings), the QR button to join, + for a
// new room (iOS; a FAB on Android); the search; the update strip (settings' update.ts), back from
// the background the catching-up strip (G5), and the reminder card (NudgeCard, 0.0.4); then the rooms: pinned first, then by latest activity
// (store/rooms roomOrder), the join that waits where its room will land, and "N people online" at
// the end. No room yet: G1. A row's long press opens its menu (RowMenu).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppState, FlatList, Pressable, TextInput, View } from 'react-native'
import { useIsFocused, useNavigation } from '@react-navigation/native'
import {
  Avatar,
  Button,
  Dot,
  EmptyState,
  Icon,
  IconButton,
  LargeTitle,
  Screen,
  Spinner,
  T,
  TopBar
} from '../../ui'
import { useTheme } from '../../theme/theme'
import { fonts } from '../../theme/tokens'
import { t } from '../../i18n'
import { useMe } from '../../store/me'
import {
  isPinnedRoom,
  peersOnline,
  stillWaiting,
  useJoining,
  useListedRooms,
  useRevision,
  cancelJoin,
  type Room
} from '../../store/rooms'
import { usePref, set as setPref } from '../settings/prefs'
import { useSharing } from '../../store/sharing'
import { toast } from '../call/state/toast'
import { RoomRow } from './parts/RoomRow'
import { MarkAvatar } from './parts/RoomAvatar'
import { RowMenu } from './parts/RowMenu'
import { UpdateStrip } from './parts/UpdateStrip'
import { CatchingUp } from './parts/CatchingUp'
import { KeepOpen } from './parts/KeepOpen'
import { NudgeCard } from './parts/NudgeCard'
import { AskCards } from '../settings/AskCards'
import { StatusSheet } from '../settings/StatusSheet'
import { useStatus } from '../settings/status'

const TICK_MS = 15 * 1000 // how often the times in the list are written again

type Item = { kind: 'room'; room: Room } | { kind: 'joining' }

export function RoomsScreen() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const { me, state } = useMe()
  // under a chat, the list draws nothing until it shows again (store/rooms useRevision)
  const held = !useIsFocused()
  const revision = useRevision(held)
  const all = useListedRooms(held)
  const joining = useJoining(held)
  // 0.0.4 item 6: held on while you share your screen
  const own = usePref('privacyScreen')
  const sharing = useSharing()
  const hidden = own || sharing
  const [query, setQuery] = useState('')
  const [menuFor, setMenuFor] = useState<Room | null>(null)
  const [statusOpen, setStatusOpen] = useState(false)
  const status = useStatus()
  const now = useClock()

  const rooms = useMemo(() => matching(all, query), [all, query])
  // The join that waits goes after the pinned rooms, where its room will land (desktop rowsOf)
  const items = useMemo<Item[]>(() => {
    const list: Item[] = rooms.map((room) => ({ kind: 'room', room }))
    if (!joining || query) return list
    let cut = rooms.findIndex((room) => !isPinnedRoom(room))
    if (cut === -1) cut = rooms.length
    list.splice(cut, 0, { kind: 'joining' })
    return list
  }, [rooms, joining, query])

  const open = useCallback(
    (room: Room) => navigation.navigate('chat.Chat', { roomId: room.id }),
    [navigation]
  )
  const newRoom = () => navigation.navigate('rooms.New', { mode: 'create' })
  const join = () => navigation.navigate('rooms.New', { mode: 'join' })
  const empty = all.length === 0 && !joining

  const header = (
    <View>
      <LargeTitle>{t('Rooms')}</LargeTitle>
      {/* 1.0.12: a device waiting to be added, a PIN reset to approve (the list's own inset) */}
      <View style={{ marginHorizontal: empty ? 0 : -8 }}>
        <AskCards />
      </View>
      {empty ? null : <SearchField value={query} onChange={setQuery} />}
      <UpdateStrip />
      <CatchingUp />
      <KeepOpen />
      {/* 0.0.4 (item 16): save the words, Lock Capy, Add a device, one quiet card at a time */}
      <NudgeCard />
    </View>
  )

  return (
    <Screen>
      <TopBar
        left={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={t('Your status')}
              hitSlop={6}
              onPress={() => setStatusOpen(true)}
            >
              <Avatar
                name={me?.name || me?.tag}
                look={me?.look ?? 0}
                photo={me?.photo}
                size={34}
                presence={status.now}
              />
            </Pressable>
          </View>
        }
        center={
          theme.android ? (
            <View
              style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 }}
            >
              <T size={20} weight={600} numberOfLines={1} accessibilityRole='header'>
                {t('Rooms')}
              </T>
            </View>
          ) : (
            <View style={{ flex: 1 }} />
          )
        }
        actions={
          <>
            {theme.ios ? (
              <IconButton
                name={hidden ? 'eye-off' : 'eye'}
                label={t('Privacy screen')}
                variant={hidden ? 'on' : undefined}
                onPress={() => {
                  if (sharing && own) {
                    setPref('privacyScreen', false)
                    toast(t('The privacy screen stays on while you share your screen.'))
                  } else if (sharing) {
                    toast(t('The privacy screen stays on while you share your screen.'))
                  } else setPref('privacyScreen', !hidden)
                }}
              />
            ) : null}
            <IconButton name='qr' label={t('Join a room')} onPress={join} />
            {theme.ios ? (
              <IconButton name='plus' label={t('New room')} variant='accent' onPress={newRoom} />
            ) : null}
          </>
        }
      />
      {empty && state !== 'ready' ? (
        // a linked device's account opening again at a start (its rooms come once it has)
        <View style={{ flex: 1 }}>
          {header}
          <EmptyState title={t('Opening your account here…')} />
        </View>
      ) : empty ? (
        <View style={{ flex: 1 }}>
          {header}
          <EmptyState
            title={t('No rooms yet')}
            text={t(
              'Create a room to meet in and invite people, or join one with an invite you got.'
            )}
          >
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              <Button
                small
                kind='primary'
                icon='plus'
                label={t('Create a room')}
                onPress={newRoom}
              />
              <Button small icon='link' label={t('Join with an invite')} onPress={join} />
            </View>
          </EmptyState>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => (item.kind === 'room' ? item.room.id : 'joining')}
          renderItem={({ item }) =>
            item.kind === 'joining' ? (
              <JoiningRow onOpen={() => navigation.navigate('rooms.Waiting')} />
            ) : (
              <RoomRow
                room={item.room}
                rev={revision}
                now={now}
                hidden={hidden}
                onOpen={open}
                onMenu={setMenuFor}
              />
            )
          }
          extraData={[now, revision, hidden]}
          ListHeaderComponent={header}
          ListEmptyComponent={
            query ? (
              <T muted size={14} align='center' style={{ marginTop: 24, marginHorizontal: 20 }}>
                {t('No room matches “{query}”.', { query })}
              </T>
            ) : null
          }
          ListFooterComponent={<OnlineLine held={held} />}
          // "N people online" at the foot of the screen when the rooms don't fill it (the design)
          ListFooterComponentStyle={{ flexGrow: 1, justifyContent: 'flex-end' }}
          contentContainerStyle={{
            flexGrow: 1,
            paddingHorizontal: 8,
            paddingBottom: theme.android ? 0 : 4
          }}
          keyboardShouldPersistTaps='handled'
          keyboardDismissMode='on-drag'
        />
      )}
      {theme.android ? (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('New room')}
          onPress={newRoom}
          style={({ pressed }) => ({
            position: 'absolute',
            end: 20,
            bottom: 20,
            width: 56,
            height: 56,
            borderRadius: 16,
            backgroundColor: pressed ? theme.btnPrimaryBgActive : theme.accent,
            alignItems: 'center',
            justifyContent: 'center',
            elevation: 6
          })}
        >
          <Icon name='plus' color={theme.onAccent} />
        </Pressable>
      ) : null}
      <RowMenu room={menuFor} onClose={() => setMenuFor(null)} />
      <StatusSheet visible={statusOpen} onClose={() => setStatusOpen(false)} />
    </Screen>
  )
}

// Rooms whose name, or one of whose people's names, has the words typed (desktop matchingRooms)
function matching(rooms: Room[], query: string) {
  const words = query.trim().toLowerCase()
  if (!words) return rooms
  return rooms.filter(
    (room) =>
      (room.name || '').toLowerCase().includes(words) ||
      [...room.members.values()].some((member) => member.name?.toLowerCase().includes(words))
  )
}

// The clock the list's times are written against: "now" becomes the time, today's times become
// Yesterday…, every 15 s and when Capy comes back to the front
function useClock() {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(Date.now())
    })
    return () => {
      clearInterval(timer)
      sub.remove()
    }
  }, [])
  return now
}

// mobile.css .search: 40 high and 12 round on iOS, a 52 high pill on Android
function SearchField({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const theme = useTheme()
  const input = useRef<TextInput>(null)
  return (
    <Pressable
      onPress={() => input.current?.focus()}
      style={{
        marginHorizontal: 16,
        marginTop: 8,
        marginBottom: theme.android ? 8 : 6,
        height: theme.android ? 52 : 40,
        borderRadius: theme.android ? 999 : 12,
        backgroundColor: theme.surface2,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: theme.android ? 16 : 12
      }}
    >
      <Icon name='search' size={18} color={theme.text4} />
      <TextInput
        ref={input}
        value={value}
        onChangeText={onChange}
        placeholder={t('Search rooms')}
        placeholderTextColor={theme.text4}
        accessibilityLabel={t('Search rooms')}
        autoCorrect={false}
        autoCapitalize='none'
        returnKeyType='search'
        clearButtonMode='while-editing'
        selectionColor={theme.accent}
        style={{
          flex: 1,
          fontFamily: fonts[400],
          fontSize: 16,
          color: theme.text,
          paddingVertical: 0,
          textAlign: 'auto'
        }}
      />
      {value && theme.android ? (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Clear')}
          onPress={() => onChange('')}
        >
          <Icon name='x' size={18} color={theme.text4} />
        </Pressable>
      ) : null}
    </Pressable>
  )
}

// The join that waits (13.19): a spinner, then a clock once it has waited 10 minutes; Cancel calls
// it off (the worker leaves nothing of it), a tap opens the wait (G3)
function JoiningRow({ onOpen }: { onOpen: () => void }) {
  const theme = useTheme()
  const still = stillWaiting()
  const line = still
    ? t('Still waiting for a member to let you in')
    : t('Waiting for someone to let you in')
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={t('Joining…') + ', ' + line}
      onPress={onOpen}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 10,
        paddingHorizontal: 10,
        borderRadius: 14,
        backgroundColor: pressed ? theme.surfaceSelected : 'transparent'
      })}
    >
      <MarkAvatar>
        {still ? <Icon name='clock' color={theme.text3} /> : <Spinner size={20} />}
      </MarkAvatar>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight={700} numberOfLines={1}>
          {t('Joining…')}
        </T>
        <T size={14} muted numberOfLines={1} style={{ marginTop: 2 }}>
          {line}
        </T>
      </View>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Cancel joining')}
        hitSlop={12}
        onPress={cancelJoin}
      >
        <T size={12} muted>
          {t('Cancel')}
        </T>
      </Pressable>
    </Pressable>
  )
}

// "4 people online": the people of your rooms online now, other than you (desktop onlineText)
function OnlineLine({ held }: { held: boolean }) {
  useRevision(held)
  const count = peersOnline()
  const text =
    count === 0
      ? t('Nobody else online')
      : count === 1
        ? t('1 person online')
        : t('{count} people online', { count })
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingTop: 10,
        paddingBottom: 8,
        paddingHorizontal: 12
      }}
      accessibilityRole='text'
    >
      <Dot kind={count > 0 ? 'on' : undefined} />
      <T size={13} muted>
        {text}
      </T>
    </View>
  )
}
