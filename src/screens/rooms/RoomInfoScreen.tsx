import { useEffect, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { usePreventScreenCapture } from 'expo-screen-capture'
import * as bus from '../../worker/bus'
import { Avatar, Cell, Group, GroupHeader, Screen, T, TopBar, Badge, confirm } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import {
  isOwner,
  mayRun,
  onlineMembers,
  presentMembers,
  roomTitle,
  useRoom,
  type Member,
  type Room
} from '../../store/rooms'
import { isMuted, setMuted } from '../../store/roomPrefs'
import { getMe } from '../../store/me'
import { RoomAvatar } from './parts/RoomAvatar'
import { MemberChips, SmallChip, presenceOf } from './parts/Chips'
import { shownStatus } from '../settings/status'
import { Glyph } from './parts/Glyph'
import { backLabel, confirmLeave, copyInvite } from './actions'
import { FitButton } from './parts/Fit'
import { snack } from './parts/Snack'
import { nextMeetingLine } from './meetingsText'
import { useMeetings } from '../meetings/state'
import { useRoomId } from './parts/roomParam'
import { eraseClock, eraseRule, useClockTick } from '../chat/lib/secureClock'
import { usePictureViewer } from '../chat/parts/Viewer'
import { useDevPress } from '../../dev/press'
import { useReports } from './reports'
import { extension, usePersonOrg } from '../../extension'
import { addableTo } from '../../lib/contacts'
import { useContacts } from '../../store/contacts'
import { AddPeopleSheet } from './parts/AddPeopleSheet'

export function RoomInfoScreen() {
  const room = useRoom(useRoomId())
  const navigation = useNavigation<any>()
  useEffect(() => {
    if (!room && navigation.canGoBack()) navigation.goBack()
  }, [room, navigation])
  if (!room) return <Screen>{null}</Screen>
  return room.secure ? <SecureInfo room={room} /> : <Info room={room} />
}

function SecureInfo({ room }: { room: Room }) {
  usePreventScreenCapture('secure-room-info')
  return <Info room={room} />
}

function Info({ room }: { room: Room }) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const members = sortedMembers(room)
  const online = onlineMembers(room).length
  const owner = presentMembers(room).find((member) => member.owner || member.role === 'owner')
  const records = !room.secure && !room.banned
  const decisions = useDecisionCount(room, records)
  const runs = records && mayRun(room)
  const reports = useReports(room.id, runs)
  const me = getMe()
  const myOpen = room.tasks.filter((task) => task && !task.done && task.owner === me?.key).length
  const count = members.length
  const meta = [
    count === 0
      ? t('Only you so far')
      : count === 1
        ? t('1 member')
        : t('{count} members', { count }),
    online > 0 ? t('{count} online', { count: online }) : '',
    owner && !owner.me && owner.name ? t('made by {name}', { name: owner.name }) : ''
  ]
    .filter(Boolean)
    .join(' · ')
  useMeetings()
  const next = records ? nextMeetingLine(room.id) : ''
  const go = (name: string) => () => navigation.navigate(name, { roomId: room.id })
  const contacts = useContacts()
  const people =
    room.banned || room.direct?.waiting || (room.secure && !isOwner(room))
      ? []
      : addableTo(contacts, new Set(presentMembers(room).map((member) => member.key)), room.id)
  const [adding, setAdding] = useState(false)
  const picture = usePictureViewer()
  const title = roomTitle(room)
  const shown = room.direct ? room.members.get(room.direct.key)?.photo : room.photo
  const photo = shown && !room.secure ? shown : null
  useDevPress(t('Room picture'), photo ? () => picture.open(photo, title) : null)
  return (
    <Screen>
      <TopBar
        back={backLabel(title)}
        title={t('Room info')}
        actions={
          mayRun(room) ? (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={t('Edit room')}
              onPress={go('rooms.Edit')}
              hitSlop={8}
              style={{ paddingHorizontal: 6 }}
            >
              {theme.android ? (
                <Glyph name='pencil' />
              ) : (
                <T weight={600} color={theme.accent}>
                  {t('Edit')}
                </T>
              )}
            </Pressable>
          ) : null
        }
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <View
          style={{
            alignItems: 'center',
            gap: 6,
            paddingTop: 8,
            paddingHorizontal: 20,
            paddingBottom: 4
          }}
        >
          {photo ? (
            <Pressable
              accessibilityRole='imagebutton'
              accessibilityLabel={t('Room picture')}
              accessibilityHint={t('Opens it full size')}
              onPress={() => picture.open(photo, title)}
              style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
            >
              <RoomAvatar room={room} size={96} />
            </Pressable>
          ) : (
            <RoomAvatar room={room} size={96} />
          )}
          <T size={22} weight={800} align='center' accessibilityRole='header'>
            {title}
          </T>
          {room.secure ? (
            <T size={13} color={theme.danger} align='center'>
              {t('Secure · ephemeral · {count} max', { count: room.secure.capacity ?? 2 })}
            </T>
          ) : null}
          <T size={13} muted align='center'>
            {meta}
          </T>
        </View>
        <Actions room={room} />
        {extension?.RoomFacts ? <extension.RoomFacts roomId={room.id} /> : null}
        {room.banned ? (
          <T size={13} muted style={{ marginHorizontal: 20, marginTop: 12 }}>
            {t('You were removed from this room. You can still read what was said here.')}
          </T>
        ) : null}
        <Group>
          {room.secure ? null : (
            <Cell
              icon='search'
              title={t('Search')}
              subtitle={t('Messages, transcripts and minutes')}
              chevron
              onPress={go('rooms.Search')}
            />
          )}
          {records ? (
            <Cell
              icon='tasks'
              title={t('Tasks')}
              right={myOpen > 0 ? <Badge count={myOpen} /> : undefined}
              accessibilityLabel={
                myOpen > 0
                  ? t('{label}, {count} tasks open for you', { label: t('Tasks'), count: myOpen })
                  : t('Tasks')
              }
              chevron
              onPress={go('rooms.Tasks')}
            />
          ) : null}
          {records ? (
            <Cell
              icon='flag'
              title={t('Decisions')}
              value={decisions === null ? undefined : String(decisions)}
              chevron
              onPress={go('rooms.Decisions')}
            />
          ) : null}
          {records ? (
            <Cell
              icon='cal'
              title={t('Meetings')}
              subtitle={next || undefined}
              chevron
              onPress={go('rooms.Meetings')}
            />
          ) : null}
          <Cell
            icon='pin'
            title={t('Pinned messages')}
            value={String(room.pins.length)}
            chevron
            onPress={go('rooms.Pins')}
          />
          {runs ? (
            <Cell
              icon='alert'
              title={t('Reports')}
              subtitle={t('What people here reported to you and the other admins')}
              right={reports?.length ? <Badge count={reports.length} /> : undefined}
              chevron
              onPress={go('rooms.Reports')}
            />
          ) : null}
        </Group>
        <GroupHeader>{t('Members') + ' · ' + count}</GroupHeader>
        <Group>
          {people.length > 0 ? (
            <Cell icon='plus' title={t('Add people')} onPress={() => setAdding(true)} />
          ) : null}
          {members.map((member) => (
            <MemberCell
              key={member.key}
              roomId={room.id}
              member={member}
              opens={!room.secure || !!member.me}
              onPress={() =>
                navigation.navigate('rooms.Member', { roomId: room.id, key: member.key })
              }
            />
          ))}
        </Group>
        <T size={12} muted style={{ marginHorizontal: 20, marginTop: 8 }}>
          {count === 0
            ? t('Nobody has joined yet. Send the invite to bring people in.')
            : t('Everyone here but the room’s owner came in with an invite.')}
        </T>
        {room.secure ? <EraseGroup room={room} /> : <LeaveGroup room={room} />}
      </ScrollView>
      <AddPeopleSheet
        room={room}
        people={people}
        visible={adding}
        onClose={() => setAdding(false)}
      />
      {picture.viewer}
    </Screen>
  )
}

function Actions({ room }: { room: Room }) {
  const navigation = useNavigation<any>()
  const [copied, setCopied] = useState<null | boolean>(null)
  const muted = isMuted(room)
  useEffect(() => {
    if (copied === null) return
    const timer = setTimeout(() => setCopied(null), 1600)
    return () => clearTimeout(timer)
  }, [copied])
  const invite = !!room.invite && !room.banned
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'center',
        flexWrap: 'wrap',
        gap: 8,
        paddingTop: 10,
        paddingHorizontal: 16,
        paddingBottom: 4
      }}
    >
      {invite ? (
        <FitButton
          kind='primary'
          icon={copied ? 'check' : 'link'}
          variants={[t('Copy invite'), t('Copied')]}
          shown={copied ? t('Copied') : t('Copy invite')}
          onPress={async () => {
            const ok = await copyInvite(room)
            if (ok) setCopied(true)
            else snack(t("Couldn't copy the invite"))
          }}
        />
      ) : null}
      {invite && !room.secure ? (
        <FitButton
          icon='qr'
          variants={[t('Show QR')]}
          shown={t('Show QR')}
          onPress={() => navigation.navigate('rooms.Invite', { roomId: room.id })}
        />
      ) : null}
      <FitButton
        icon={muted ? 'bell-off' : 'bell'}
        variants={[t('Mute|room'), t('Unmute|room')]}
        shown={muted ? t('Unmute|room') : t('Mute|room')}
        accessibilityLabel={muted ? t('Unmute notifications') : t('Mute notifications')}
        onPress={() => setMuted(room, !muted)}
      />
    </View>
  )
}

function MemberCell({
  roomId,
  member,
  opens,
  onPress
}: {
  roomId: string
  member: Member
  opens: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  const status = shownStatus(member) || (member.online ? t('Shown as online') : '')
  const name = member.name || t('Unnamed')
  const org = usePersonOrg(roomId, member.key)
  const body = (pressed = false) => (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 52,
        paddingVertical: theme.android ? 12 : 10,
        paddingHorizontal: theme.android ? 20 : 16,
        backgroundColor: pressed ? theme.rowPressed : theme.ios ? theme.surface : 'transparent'
      }}
    >
      <Avatar
        name={member.name || member.tag}
        look={member.look ?? 0}
        photo={member.photo}
        size={34}
        presence={presenceOf(member)}
        background={theme.ios ? theme.surface : theme.bg}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <T weight={600} numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </T>
          {org ? <SmallChip label={org} /> : null}
          <MemberChips member={member} />
        </View>
        <T size={13} muted numberOfLines={1} style={{ marginTop: 1 }}>
          {status}
        </T>
      </View>
    </View>
  )
  if (!opens) return body()
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={[name, ...(org ? [org] : []), ...chipWords(member), status].join(', ')}
      onPress={onPress}
    >
      {({ pressed }) => body(pressed)}
    </Pressable>
  )
}

function chipWords(member: Member) {
  const words: string[] = []
  if (member.me) words.push(t('you'))
  if (member.owner) words.push(t('owner'))
  if (member.role === 'admin') words.push(t('admin'))
  if (member.role === 'moderator') words.push(t('moderator'))
  if (member.blocked) words.push(t('blocked'))
  else if (member.banned) words.push(t('removed'))
  if (member.muted && !member.banned) words.push(t('muted'))
  return words
}

function sortedMembers(room: Room) {
  const text = (value: unknown) => (typeof value === 'string' ? value : '')
  return presentMembers(room).sort(
    (a, b) =>
      Number(!!b.online) - Number(!!a.online) ||
      Number(!!b.me) - Number(!!a.me) ||
      text(a.name).localeCompare(text(b.name))
  )
}

function useDecisionCount(room: Room, records: boolean) {
  const [count, setCount] = useState<number | null>(null)
  const ask = () => {
    if (!records) return
    bus
      .request({ type: 'get-decisions', roomId: room.id }, 'decisions')
      .then((reply) => {
        const groups = Array.isArray(reply.groups) ? reply.groups : []
        setCount(
          groups.reduce(
            (sum: number, group: any) =>
              sum + (Array.isArray(group?.decisions) ? group.decisions.length : 0),
            0
          )
        )
      })
      .catch(() => {})
  }
  useEffect(ask, [room.id, records]) // eslint-disable-line react-hooks/exhaustive-deps
  bus.useWorker('decisions-changed', (message) => {
    if (message.roomId === room.id) ask()
  })
  return count
}

function LeaveGroup({ room }: { room: Room }) {
  return (
    <Group style={{ marginBottom: 12 }}>
      <Cell
        icon='logout'
        danger
        title={t('Leave room')}
        subtitle={t('Your writers go; an invite brings you back')}
        onPress={() => confirmLeave(room)}
      />
    </Group>
  )
}

function EraseGroup({ room }: { room: Room }) {
  const owner = isOwner(room)
  useClockTick(true)
  const clock = eraseClock(room.secure, Array.isArray(room.call) && room.call.length > 0)
  const erase = async (everyone: boolean) => {
    const ok = await confirm({
      title: everyone ? t('Erase for everyone') : t('Erase from this device'),
      message: everyone
        ? t('Each device in it throws its keys away as soon as it hears. This can’t be undone.')
        : t('This phone throws its keys away. The others keep the room until it is erased there.'),
      action: everyone ? t('Erase now') : t('Erase from this device'),
      destructive: true
    })
    if (ok) {
      bus.send({ type: 'erase-room', roomId: room.id, ...(everyone ? { everyone: true } : {}) })
    }
  }
  return (
    <>
      <GroupHeader>{t('Erased')}</GroupHeader>
      <Group style={{ marginBottom: 12 }}>
        <Cell
          icon='clock'
          title={clock.text || t('Erases when the call ends')}
          subtitle={eraseRule() + ' ' + t('Nothing is kept but this chat.')}
        />
        {owner ? (
          <Cell
            icon='trash'
            danger
            title={t('Erase now')}
            subtitle={t('For everyone, now. You made this room.')}
            chevron
            onPress={() => erase(true)}
          />
        ) : null}
        <Cell
          icon='trash'
          danger
          title={t('Erase from this device')}
          onPress={() => erase(false)}
        />
      </Group>
    </>
  )
}
