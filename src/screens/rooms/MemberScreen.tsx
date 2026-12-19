/* global __DEV__ */
// B7 · A member's card, the desktop's redesigned card (scratchpad member-card/spec.md, from
// renderer/js/ui/trust.js showPerson) as a page. Who: their face, name, the member list's chips, one
// presence word and their own status line, and the other rooms you share. Then one row each, its
// action at the end: their role here and what it may do (a verb, or "Change role" when there are
// two), whether they can post (Mute / Unmute, for whoever runs the room; 1.0.12: a mute deletes all
// they wrote in the room, so it asks first) or removed (Let back in). Remove from room comes last,
// apart, and asks first. The card never works out rights: it draws what the worker's members list
// says (grants, runs). As on the desktop, the card has no #tag (nor its copy, which the test release
// hides: renderer/css/simple.css) and no safety code or Verify. Since 0.0.4 (NEXT-ROUND-MOBILE-0.0.4
// D1/D2, as Keet has them, for the stores' rules on what people write to each other) someone else's
// card in an open room has Report (to the room's owner and admins, ReportScreen) and Block / Unblock
// on the phone: the account's block the worker always kept (9.3), which hides their messages and
// calls on all your devices and keeps them out of the rooms you own or run, so it asks first. A
// block shows as the head's chip too. The desktop's test release still shows no Block.
import { useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useNavigation, useRoute } from '@react-navigation/native'
import * as bus from '../../worker/bus'
import { Avatar, Button, Group, Screen, Sheet, T, TopBar, confirm, isPhoto } from '../../ui'
import { usePictureViewer } from '../chat/parts/Viewer'
import { useDevPress } from '../../dev/press'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { useRoom, type Member, type Room } from '../../store/rooms'
import { MemberChips, presenceOf, presenceWord } from './parts/Chips'
import { Glyph } from './parts/Glyph'
import { SheetItem } from './parts/SheetItem'
import { sayError } from './actions'
import { FitButton } from './parts/Fit'
import { useRoomId } from './parts/roomParam'
import { mayBlockPerson } from './lib/blockRules'
import { mayReportPerson } from './lib/reportRules'

const ROLE_ACTIONS: Record<string, string> = {
  admin: 'Make admin',
  moderator: 'Make moderator',
  member: 'Remove role'
}

type Contact = {
  key: string
  blocked?: boolean
  rooms?: { id: string; name: string }[]
}

export function MemberScreen() {
  const route = useRoute<any>()
  const navigation = useNavigation<any>()
  const room = useRoom(useRoomId())
  const asked = String(route.params?.key || '')
  // a dev link names a member by place ('@0'), as roomParam.ts does a room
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
  const contact = useContact(member.key, !member.me && !room.secure)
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
  // their photo opens full size in the chat's viewer (0.0.3 item 9); a letter opens nothing, and
  // a secure room shows nothing of anyone full size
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
            {/* the #tag and its copy go here once the test release shows them (simple.css) */}
            <T size={14} muted>
              {presenceWord(member)}
              {member.status ? ' · ' + member.status : ''}
            </T>
          </View>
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
                      // 1.0.12 (16bb): muting deletes all they wrote in the room, for everyone, so
                      // it asks first; an unmute gives back only the right to post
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

// The role row: what they are and what that may do (workers/lib/roles.js may), with the verb you
// may use on it, or "Change role" when you may use two (never three buttons in a row)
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

// A row of the card (the Settings row pattern: the tile, a title, one line, the action at the end)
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

// "Also with you in Design and Ops": the rooms you share other than this one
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

// The worker's contact for this person (9.3: a block held from before 1.0.12, the rooms you share),
// kept fresh
function useContact(key: string, wanted: boolean) {
  const [contact, setContact] = useState<Contact | null>(null)
  const pick = (list: unknown) => {
    if (!Array.isArray(list)) return
    const found = list.find((item) => item && typeof item === 'object' && item.key === key)
    setContact(found ? (found as Contact) : null)
  }
  useEffect(() => {
    if (!wanted) return
    bus.request({ type: 'get-contacts' }, 'contacts').then(
      (reply) => pick(reply.contacts),
      () => {}
    )
  }, [key, wanted]) // eslint-disable-line react-hooks/exhaustive-deps
  bus.useWorker('contacts', (message) => {
    if (wanted) pick(message.contacts)
  })
  return contact
}

// A click turns the card's actions off until the lists that answer it come (members, contacts),
// or the worker says why it didn't (an error for that request turns them back on, with the reason)
function usePending(room: Room, member: Member) {
  const [busy, setBusy] = useState<string | null>(null)
  // the members list comes again as new records: this person's record changing is the answer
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
