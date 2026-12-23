import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AppState, FlatList, Pressable, View } from 'react-native'
import { useIsFocused, useNavigation } from '@react-navigation/native'
import {
  Avatar,
  Badge,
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
import { t } from '../../i18n'
import { useMe } from '../../store/me'
import {
  peersOnline,
  stillWaiting,
  useJoining,
  useRevision,
  cancelJoin,
  roomTitle,
  type Room
} from '../../store/rooms'
import { isPinnedRoom } from '../../store/roomPrefs'
import { useListedRooms } from '../../store/roomList'
import { usePref, set as setPref } from '../settings/prefs'
import { useSharing } from '../../store/sharing'
import { toast } from '../call/state/toast'
import { useOfferCount } from '../../store/contacts'
import { RoomRow } from './parts/RoomRow'
import { SearchField } from './parts/SearchField'
import { MarkAvatar } from './parts/RoomAvatar'
import { RowMenu } from './parts/RowMenu'
import { UpdateStrip } from './parts/UpdateStrip'
import { CatchingUp } from './parts/CatchingUp'
import { KeepOpen } from './parts/KeepOpen'
import { NudgeCard } from './parts/NudgeCard'
import { AskCards } from '../settings/AskCards'
import { StatusSheet } from '../settings/StatusSheet'
import { useStatus } from '../settings/status'
import { extension } from '../../extension'

const TICK_MS = 15 * 1000

type Item =
  | { kind: 'room'; room: Room }
  | { kind: 'joining' }
  | { kind: 'header'; key: string; header: ReactNode }

const useSections = extension?.useRoomSections ?? (() => null)

export function RoomsScreen() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const { me, state } = useMe()
  const held = !useIsFocused()
  const revision = useRevision(held)
  const all = useListedRooms(held)
  const joining = useJoining(held)
  const own = usePref('privacyScreen')
  const sharing = useSharing()
  const hidden = own || sharing
  const [query, setQuery] = useState('')
  const [menuFor, setMenuFor] = useState<Room | null>(null)
  const [statusOpen, setStatusOpen] = useState(false)
  const status = useStatus()
  const now = useClock()
  const requests = useOfferCount()

  const rooms = useMemo(() => matching(all, query), [all, query])
  const sections = useSections(rooms)
  const items = useMemo<Item[]>(() => {
    if (sections && !query) {
      const list: Item[] = joining ? [{ kind: 'joining' }] : []
      for (const section of sections) {
        list.push({ kind: 'header', key: section.key, header: section.header })
        for (const room of section.rooms) list.push({ kind: 'room', room })
      }
      return list
    }
    const list: Item[] = rooms.map((room) => ({ kind: 'room', room }))
    if (!joining || query) return list
    let cut = rooms.findIndex((room) => !isPinnedRoom(room))
    if (cut === -1) cut = rooms.length
    list.splice(cut, 0, { kind: 'joining' })
    return list
  }, [rooms, sections, joining, query])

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
      <View style={{ marginHorizontal: empty ? 0 : -8 }}>
        <AskCards />
      </View>
      {empty ? null : <SearchField value={query} onChange={setQuery} label={t('Search rooms')} />}
      <UpdateStrip />
      <CatchingUp />
      <KeepOpen />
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
            <View>
              <IconButton
                name='people'
                label={
                  requests > 0
                    ? t(requests === 1 ? '{label}, {count} request' : '{label}, {count} requests', {
                        label: t('People'),
                        count: requests
                      })
                    : t('People')
                }
                onPress={() => navigation.navigate('rooms.People')}
              />
              {requests > 0 ? (
                <View pointerEvents='none' style={{ position: 'absolute', top: -4, end: -4 }}>
                  <Badge count={requests > 99 ? '99+' : requests} />
                </View>
              ) : null}
            </View>
            <IconButton name='qr' label={t('Join a room')} onPress={join} />
            {theme.ios ? (
              <IconButton name='plus' label={t('New room')} variant='accent' onPress={newRoom} />
            ) : null}
          </>
        }
      />
      {empty && state !== 'ready' ? (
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
          keyExtractor={(item) =>
            item.kind === 'room'
              ? item.room.id
              : item.kind === 'header'
                ? 'section/' + item.key
                : 'joining'
          }
          renderItem={({ item }) =>
            item.kind === 'header' ? (
              <>{item.header}</>
            ) : item.kind === 'joining' ? (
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
            ) : undefined
          }
          ListFooterComponent={<OnlineLine held={held} />}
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

function matching(rooms: Room[], query: string) {
  const words = query.trim().toLowerCase()
  if (!words) return rooms
  return rooms.filter(
    (room) =>
      roomTitle(room).toLowerCase().includes(words) ||
      [...room.members.values()].some((member) => member.name?.toLowerCase().includes(words))
  )
}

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
