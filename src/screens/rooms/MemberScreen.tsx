/* global __DEV__ */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native'
import * as bus from '../../worker/bus'
import { Avatar, Button, Group, Screen, Sheet, T, TopBar, confirm, isPhoto } from '../../ui'
import { usePictureViewer } from '../chat/parts/Viewer'
import { useDevPress } from '../../dev/press'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { useRoom, type Member, type Room } from '../../store/rooms'
import { MemberChips, presenceOf, presenceWord } from './parts/Chips'
import { shownStatus, untilLabel } from '../settings/status'
import { Glyph } from './parts/Glyph'
import { SheetItem } from './parts/SheetItem'
import { backLabel, sayError } from './actions'
import { FitButton } from './parts/Fit'
import { useRoomId } from './parts/roomParam'
import { mayBlockPerson } from './lib/blockRules'
import { mayReportPerson } from './lib/reportRules'
import { refreshContacts, useContacts } from '../../store/contacts'
import { ContactButtons } from './parts/ContactButtons'

const ROLE_ACTIONS: Record<string, string> = {
  admin: 'Make admin',
  moderator: 'Make moderator',
  member: 'Remove role'
}

export function MemberScreen() {
  const route = useRoute<any>()
  const navigation = useNavigation<any>()
  const room = useRoom(useRoomId())
  const asked = String(route.params?.key || '')
  const key =
    __DEV__ && room && /^@\d+$/.test(asked)
      ? ([...room.members.keys()][Number(asked.slice(1))] ?? asked)
      : asked
  const member = room?.members.get(key)
  useEffect(() => {
    if ((!room || !member) && navigation.canGoBack()) navigation.goBack()
  }, [room, member, navigation])
  if (!room || !member) return <Screen>{null}</Screen>
  return <Card room={room} member={member} />
}

function Card({ room, member }: { room: Room; member: Member }) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const contacts = useContacts()
  useFocusEffect(useCallback(() => refreshContacts(), []))
  const contact =
    member.me || room.secure ? null : (contacts?.find((item) => item.key === member.key) ?? null)
  const pending = usePending(room, member)
  const name = member.name || t('Unnamed')
  const blocked = contact?.blocked ?? !!member.blocked
  const grants = (member.grants || []).filter((role) => role in ROLE_ACTIONS)
  const others = (contact?.rooms || []).filter((other) => other.id !== room.id)
  const secure = !!room.secure
  const send = (type: string, fields: Record<string, unknown>) => {
    pending.start(type)
    bus.send({ type, roomId: room.id, key: member.key, ...fields })
  }
  const picture = usePictureViewer()
  const photo = isPhoto(member.photo) && !secure ? member.photo : null
  useDevPress(t('Photo of {name}', { name }), photo ? () => picture.open(photo, name) : null)
  const face = (
    <Avatar
      name={member.name || member.tag}
      look={member.look ?? 0}
      photo={member.photo}
      size={96}
      presence={presenceOf(member)}
    />
  )
  return (
    <Screen>
      <TopBar back={t('Room info')} title={name} />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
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
              accessibilityLabel={t('Photo of {name}', { name })}
              accessibilityHint={t('Opens it full size')}
              onPress={() => picture.open(photo, name)}
              style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
            >
              {face}
            </Pressable>
          ) : (
            face
          )}
          <T size={22} weight={800} align='center' accessibilityRole='header'>
            {name}
          </T>
          <View
            style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}
          >
            <MemberChips member={{ ...member, blocked }} />
          </View>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              flexWrap: 'wrap',
              justifyContent: 'center'
            }}
          >
            <T size={14} muted>
              {[
                presenceWord(member),
                shownStatus(member),
                member.status && (member.clears || 0) > Date.now()
                  ? untilLabel(member.clears || 0)
                  : ''
              ]
                .filter(Boolean)
                .join(' · ')}
            </T>
          </View>
          {contacts && mayBlockPerson(room, member) && !blocked ? (
            <ContactButtons
              personKey={member.key}
              name={name}
              state={contact?.state ?? null}
              editBack={backLabel(name)}
            />
          ) : null}
          {others.length > 0 ? (
            <T size={13} muted align='center'>
              {alsoWith(others.map((other) => other.name))}
            </T>
          ) : null}
        </View>

        <Group>
          {member.banned ? (
            <Row
              icon='x'
              danger
              title={t('Removed from this room')}
              line={t(
                'They’re taken out of the room and can’t come back, even with the invite. What they wrote stays.'
              )}
              action={
                member.runs ? (
                  <Button
                    small
                    kind='ghost'
                    label={t('Let back in')}
                    disabled={pending.busy}
                    onPress={() => send('set-banned', { banned: false })}
                  />
                ) : null
              }
            />
          ) : (
            <RoleRow
              member={member}
              grants={grants}
              disabled={pending.busy}
              onGrant={(role) => send('set-role', { role })}
            />
          )}
          {!member.banned && !member.me && (member.runs || member.muted) ? (
            <Row
              icon='message'
              title={member.muted ? t('Muted|chat') : t('Can post')}
              line={
                member.muted
                  ? t('Reads the room but can’t post in it until they’re unmuted.')
                  : t('Reads the room and writes in it.')
              }
              action={
                member.runs ? (
                  <FitButton
                    kind='ghost'
                    variants={[t('Mute|chat'), t('Unmute|chat')]}
                    shown={member.muted ? t('Unmute|chat') : t('Mute|chat')}
                    disabled={pending.busy}
                    onPress={async () => {
                      if (member.muted) return send('set-muted', { muted: false })
                      const ok = await confirm({
                        title: t(
                          'Mute {name} and delete all their messages in this room for everyone?',
                          { name }
                        ),
                        message:
                          t('This can’t be undone.') +
                          '\n\n' +
                          t('People who already saved a copy outside Capy keep it.'),
                        action: t('Mute and delete'),
                        destructive: true
                      })
                      if (ok) send('set-muted', { muted: true })
                    }}
                  />
                ) : null
              }
            />
          ) : null}
        </Group>

        {mayBlockPerson(room, member) ? (
          <Group style={{ marginTop: 24 }}>
            {mayReportPerson(room, member) ? (
              <Row
                icon='alert'
                title={t('Report {name}', { name })}
                line={t('Only the room’s owner and admins see it')}
                onPress={() =>
                  navigation.navigate('rooms.Report', { roomId: room.id, key: member.key })
                }
              />
            ) : null}
            <Row
              icon={blocked ? 'eye' : 'eye-off'}
              danger={!blocked}
              title={blocked ? t('Unblock {name}', { name }) : t('Block {name}', { name })}
              line={
                blocked
                  ? t('You see their messages and calls again')
                  : t('Their messages and calls are hidden on all your devices')
              }
              onPress={
                pending.busy
                  ? undefined
                  : async () => {
                      if (blocked) return send('set-contact', { blocked: false })
                      const ok = await confirm({
                        title: t('Block {name}?', { name }),
                        message:
                          t(
                            'You won’t see their messages or calls, here or on your other devices. In the rooms you own or run, they’re removed and can’t come back with the invite. They aren’t told you blocked them, but they see they were removed.'
                          ) +
                          '\n\n' +
                          t(
                            'You can unblock them from their card or in Settings → Privacy & security.'
                          ),
                        action: t('Block'),
                        destructive: true
                      })
                      if (ok) send('set-contact', { blocked: true })
                    }
              }
            />
          </Group>
        ) : null}

        {member.me ? (
          <View style={{ paddingHorizontal: 20, marginTop: 16 }}>
            <Button
              wide
              label={t('Edit profile')}
              onPress={() => navigation.navigate('settings.Profile')}
            />
          </View>
        ) : secure ? (
          <View
            style={{
              flexDirection: 'row',
              gap: 8,
              alignItems: 'center',
              marginHorizontal: 20,
              marginTop: 16
            }}
          >
            <Glyph name='lock' size={14} color={theme.text4} />
            <T size={12} muted style={{ flex: 1 }}>
              {t('Secure room: only its chat is kept, until it’s erased.')}
            </T>
          </View>
        ) : member.runs && !member.banned ? (
          <Group style={{ marginTop: 24 }}>
            <DangerRow
              title={t('Remove from room')}
              line={t('Can’t come back, even with the invite')}
              disabled={pending.busy}
              onPress={async () => {
                const ok = await confirm({
                  title: room.name
                    ? t('Remove {name} from {room}?', { name, room: room.name })
                    : t('Remove {name} from this room?', { name }),
                  message:
                    t(
                      'They’re taken out of the room and can’t come back, even with the invite. What they wrote stays.'
                    ) +
                    '\n\n' +
                    t('You can let them back in from their card.'),
                  action: t('Remove from room'),
                  destructive: true
                })
                if (ok) send('set-banned', { banned: true })
              }}
            />
          </Group>
        ) : null}
      </ScrollView>
      {picture.viewer}
    </Screen>
  )
}

function RoleRow({
  member,
  grants,
  disabled,
  onGrant
}: {
  member: Member
  grants: string[]
  disabled: boolean
  onGrant: (role: string) => void
}) {
  const [menu, setMenu] = useState(false)
  const role = member.owner
    ? 'owner'
    : member.role === 'admin' || member.role === 'moderator'
      ? member.role
      : 'member'
  const title = {
    owner: t('Owner'),
    admin: t('Admin'),
    moderator: t('Moderator'),
    member: t('Member')
  }[role]
  const line = {
    owner: t('Made this room and runs it. Names admins and moderators.'),
    admin: t(
      'Can delete anyone’s messages, mute or remove people, run calls and rename the room. Names moderators.'
    ),
    moderator: t('Can delete anyone’s messages.'),
    member: t('Reads and posts like everyone here.')
  }[role]
  const action =
    grants.length === 1 ? (
      <Button
        small
        kind='ghost'
        label={t(ROLE_ACTIONS[grants[0]])}
        disabled={disabled}
        onPress={() => onGrant(grants[0])}
      />
    ) : grants.length > 1 ? (
      <Button
        small
        kind='ghost'
        label={t('Change role')}
        iconAfter='chev-d'
        disabled={disabled}
        onPress={() => setMenu(true)}
      />
    ) : null
  return (
    <>
      <Row icon={role === 'owner' ? 'key' : 'people'} title={title} line={line} action={action} />
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        {grants.map((grant) => (
          <SheetItem
            key={grant}
            title={t(ROLE_ACTIONS[grant])}
            onPress={() => {
              setMenu(false)
              onGrant(grant)
            }}
          />
        ))}
      </Sheet>
    </>
  )
}

function Row({
  icon,
  title,
  line,
  action,
  danger,
  ok,
  onPress
}: {
  icon: string
  title: string
  line: string
  action?: React.ReactNode
  danger?: boolean
  ok?: boolean
  onPress?: () => void
}) {
  const theme = useTheme()
  const tone = danger
    ? { bg: theme.dangerSoft, fg: theme.danger }
    : ok
      ? { bg: theme.successSoft, fg: theme.success }
      : { bg: theme.surface2, fg: theme.text2 }
  const body = (pressed = false) => (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 56,
        paddingVertical: theme.android ? 14 : 12,
        paddingHorizontal: theme.android ? 20 : 16,
        backgroundColor: pressed ? theme.rowPressed : theme.ios ? theme.surface : 'transparent'
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: theme.android ? 18 : 10,
          backgroundColor: tone.bg,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Glyph name={icon} size={18} color={tone.fg} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T
          weight={600}
          color={danger ? theme.danger : ok ? theme.success : theme.text}
          accessibilityLiveRegion='polite'
        >
          {title}
        </T>
        <T size={13} muted style={{ marginTop: 1 }}>
          {line}
        </T>
      </View>
      {action}
    </View>
  )
  if (!onPress) return body()
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={title + ', ' + line}
      onPress={onPress}
    >
      {({ pressed }) => body(pressed)}
    </Pressable>
  )
}

function DangerRow({
  title,
  line,
  disabled,
  onPress
}: {
  title: string
  line: string
  disabled?: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={title + ', ' + line}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 52,
        justifyContent: 'center',
        paddingVertical: theme.android ? 14 : 10,
        paddingHorizontal: theme.android ? 20 : 16,
        backgroundColor: pressed ? theme.rowPressed : theme.ios ? theme.surface : 'transparent'
      })}
    >
      <T weight={600} color={disabled ? theme.btnDangerInkOff : theme.danger}>
        {title}
      </T>
      <T size={13} color={disabled ? theme.btn2InkOff : theme.text3} style={{ marginTop: 1 }}>
        {line}
      </T>
    </Pressable>
  )
}

function alsoWith(names: string[]) {
  if (names.length === 1) return t('Also with you in {room}', { room: names[0] })
  if (names.length === 2) {
    return t('Also with you in {first} and {second}', { first: names[0], second: names[1] })
  }
  return t('Also with you in {first}, {second} and {count} more', {
    first: names[0],
    second: names[1],
    count: names.length - 2
  })
}

function usePending(room: Room, member: Member) {
  const [busy, setBusy] = useState<string | null>(null)
  const seen = useRef(member)
  useEffect(() => {
    if (busy && member !== seen.current && busy !== 'set-contact') setBusy(null)
    seen.current = member
  }, [busy, member])
  bus.useWorker(['error', 'contacts'], (message) => {
    if (message.type === 'contacts') {
      if (busy === 'set-contact') setBusy(null)
      return
    }
    if (busy && message.request === busy) {
      setBusy(null)
      if (message.message) sayError(message.message)
    }
  })
  return {
    busy: busy !== null,
    start: (type: string) => {
      seen.current = member
      setBusy(type)
    }
  }
}
