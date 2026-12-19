// A room in the Rooms list (B1, the desktop's sidebar.js roomRow): its face, its name (a pin when
// it's pinned here, "erased after the call" for a secure room), its last line (who is in its call,
// who types in green, or its last message) and, at the end, when that was as messaging apps say it
// and the unread count, the @ of a mention, the green call chip or the muted bell. With the privacy
// screen on (10.15) the name and the line are hidden until the room is opened.
import { memo } from 'react'
import { Pressable, View } from 'react-native'
import { Badge, Chip, Icon, T } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { shortWhen } from '../../../store/format'
import {
  isMuted,
  isPinnedRoom,
  lastMessage,
  presentMembers,
  previewOf,
  unreadCount,
  unreadMentions,
  type Room
} from '../../../store/rooms'
import { RoomAvatar } from './RoomAvatar'
import { Glyph } from './Glyph'
import { Hidden } from './Hidden'
import * as frames from '../../../lib/frames'
import { eraseClock, useClockTick } from '../../chat/lib/secureClock'

type Props = {
  room: Room
  rev: number // the rooms' revision, so any change (the room, a pin, a mute) redraws the row
  now: number // the clock the times are written against (a tick redraws them)
  hidden: boolean // the privacy screen
  onOpen: (room: Room) => void
  onMenu: (room: Room) => void
}

export const RoomRow = memo(function RoomRow({ room, hidden, now, onOpen, onMenu }: Props) {
  const theme = useTheme()
  frames.count('RoomRow')
  const count = unreadCount(room)
  const mentions = count > 0 ? unreadMentions(room) : 0
  const muted = isMuted(room)
  const pinned = isPinnedRoom(room)
  const message = lastMessage(room)
  const preview = previewOf(room)
  // 16i (the desktop's roomPresence): only a room of two, you and one other, has a dot, lit while
  // the other is online; a group has none and says how many of the others are online, connected
  // to this phone and showing it, never "recently active"
  const others = presentMembers(room).filter((member) => !member.me && !member.banned)
  const online = others.filter((member) => member.online).length
  const pair = others.length === 1
  const dot = pair && online === 1
  const group = others.length > 1 && online > 0 && !room.secure
  useClockTick(!!room.secure)
  const clock = room.secure ? eraseClock(room.secure, room.call.length > 0, now) : null
  const inCall = room.call.length
  const when = message ? shortWhen(message.at, now) : ''
  const name = room.name || t('Room')
  // VoiceOver / TalkBack: "Design, 3 unread, Bruno is typing" (spec §8)
  const label = [
    pinned ? t('{room}, pinned', { room: name }) : name,
    room.secure ? t('Secure room') : '',
    clock?.text || '',
    group ? t('{online} of {count} online', { online, count: others.length }) : '',
    count > 0 ? t('{count} unread', { count }) : '',
    mentions > 0 ? t('Mentioned you') : '',
    inCall > 0 ? t('{count} in the call', { count: inCall }) : '',
    hidden ? '' : preview.text,
    when
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      accessibilityHint={t('Long press for more')}
      onPress={() => onOpen(room)}
      onLongPress={() => onMenu(room)}
      delayLongPress={350}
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
      <RoomAvatar room={room} online={dot} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Hidden on={hidden} style={{ flexShrink: 1 }}>
            <T weight={700} numberOfLines={1} style={{ flexShrink: 1 }}>
              {name}
            </T>
          </Hidden>
          {pinned ? <Icon name='pin' size={14} color={theme.text4} /> : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
          {clock?.text ? <Chip small kind='warn' label={clock.text} /> : null}
          {group ? (
            <Chip small label={t('{online} of {count} online', { online, count: others.length })} />
          ) : null}
          <Hidden on={hidden} style={{ flex: 1, minWidth: 0 }}>
            <T
              size={14}
              numberOfLines={1}
              color={preview.kind === 'typing' ? theme.success : theme.text3}
            >
              {preview.text}
            </T>
          </Hidden>
        </View>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 6, flexShrink: 0 }}>
        {when ? (
          <T size={12} color={theme.text4} lineHeight={16}>
            {when}
          </T>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
          {inCall > 0 ? <Badge call count={inCall} /> : null}
          {mentions > 0 ? <Badge count='@' /> : null}
          {count > 0 ? (
            muted ? (
              <MutedBadge count={count} />
            ) : (
              <Badge count={count > 99 ? '99+' : count} />
            )
          ) : muted && inCall === 0 ? (
            <Glyph name='bell-off' size={16} color={theme.text4} />
          ) : null}
        </View>
      </View>
    </Pressable>
  )
})

// A muted room's count: there, but quiet
function MutedBadge({ count }: { count: number }) {
  const theme = useTheme()
  return (
    <View
      style={{
        minWidth: 22,
        height: 22,
        paddingHorizontal: 7,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.surface2
      }}
    >
      <T size={12} weight={700} color={theme.text3} lineHeight={16}>
        {count > 99 ? '99+' : String(count)}
      </T>
    </View>
  )
}
