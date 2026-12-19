// B3's top bar (mobile.css .top, the desktop's chat header for a phone): back (with "Rooms" on iOS),
// the room's picture or letter, its name and one line under it (members · online · who's typing; a
// secure room's red "Secure room" first), the one Call button (lavender to start; green with the
// count while a call is on, to join or go back to it; a long press: with the camera, or schedule a
// meeting) and the Room menu (Room info). The name opens Room info too. A secure room's bar is red.
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { onlineMembers, presentMembers, roomLook, type Room } from '../../../store/rooms'
import { useCatching } from '../../../store/sync'
import { Avatar, Icon, MenuSheet, T } from '../../../ui'
import { eraseClock, useClockTick } from '../lib/secureClock'
import { openCall } from '../../call'
import { typingText } from './MessageList'
import { tick } from './native'

export function ChatHeader({ room, onInfo }: { room: Room; onInfo: () => void }) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const [more, setMore] = useState(false)
  const secure = !!room.secure
  const count = presentMembers(room).length
  // who is online, as the desktop's header counts it: you while your online status is on (the
  // worker's own member says so), and the others connected to this phone and showing it
  const online = onlineMembers(room).length
  const othersOnline = onlineMembers(room).filter((member) => !member.me).length
  const typing = typingText(room)
  const people = Array.isArray(room.call) ? room.call : []
  const inCall = people.length
  const here = people.some((person) => person?.me)
  const others = presentMembers(room).filter((member) => !member.me)
  const alone = others.length > 0 && othersOnline === 0
  // just opened or back from the background, Capy is still looking for them (store/sync.ts)
  const looking = useCatching()
  // a secure room isn't called alone: someone else of it has to be online (6.3)
  const waiting = secure && inCall === 0 && othersOnline === 0
  const canCall = !room.banned && !waiting

  const members =
    count === 0
      ? t('Only you so far')
      : count === 1
        ? t('1 member')
        : t('{count} members', { count })
  const parts: { text: string; color?: string; clock?: boolean }[] = []
  // a secure room's line is its clock (16o, M11·c/d): when it is erased, then how many of how many
  useClockTick(secure)
  const clock = secure ? eraseClock(room.secure, inCall > 0) : null
  if (secure) {
    parts.push({ text: clock?.text || t('Secure room'), color: theme.warning, clock: true })
    parts.push({
      text:
        inCall > 0
          ? t('{count} in call', { count: inCall })
          : t('{count} of {total}', { count, total: room.secure?.capacity ?? count })
    })
  } else parts.push({ text: members })
  if (othersOnline > 0) {
    parts.push({ text: t('{count} online', { count: online }), color: theme.success })
  } else if (alone && looking) parts.push({ text: t('connecting…') })
  else if (alone) parts.push({ text: t('nobody else online') })
  if (typing) parts.push({ text: typing })

  const label =
    inCall === 0
      ? t('Start voice call')
      : here
        ? t('Back to the call, {count} in it', { count: inCall })
        : t('Join the call, {count} in it', { count: inCall })

  const start = (camera = false) => {
    setMore(false)
    if (canCall) openCall(room.id, { camera })
  }

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingTop: 6,
        paddingBottom: 10,
        paddingHorizontal: 16,
        minHeight: 52,
        backgroundColor: secure ? theme.dangerSoft : theme.bg,
        borderBottomWidth: secure ? 1 : 0,
        borderColor: theme.dangerBorder
      }}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Back to {name}', { name: t('Rooms') })}
        onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Tabs'))}
        hitSlop={8}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44 }}
      >
        <Icon name='arrow-l' color={theme.android ? theme.text : theme.accent} />
        {theme.ios ? (
          <T size={17} weight={600} color={theme.accent}>
            {t('Rooms')}
          </T>
        ) : null}
      </Pressable>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={
          t('Room info') + ', ' + (room.name || '') + ', ' + parts.map((p) => p.text).join(', ')
        }
        onPress={onInfo}
        style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 }}
      >
        {secure ? (
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.dangerSoft
            }}
          >
            <Icon name='lock' size={18} color={theme.danger} />
          </View>
        ) : (
          <Avatar name={room.name || '?'} look={roomLook(room)} photo={room.photo} size={34} />
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={theme.android ? 20 : 17} weight={700} numberOfLines={1}>
            {room.name || ''}
          </T>
          <T size={theme.android ? 13 : 12} weight={500} muted numberOfLines={1}>
            {parts.map((part, i) => (
              <T
                key={i}
                size={theme.android ? 13 : 12}
                weight={500}
                color={part.color ?? theme.text3}
              >
                {(i > 0 ? ' · ' : '') + part.text}
              </T>
            ))}
          </T>
        </View>
      </Pressable>
      {room.banned ? null : (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={label}
          accessibilityState={{ disabled: !canCall }}
          accessibilityHint={
            waiting ? t('Start the call when someone else is here') : t('More ways to call')
          }
          onPress={() => start(false)}
          onLongPress={() => {
            if (room.banned) return
            tick()
            setMore(true)
          }}
          style={{
            minWidth: 40,
            height: 40,
            paddingHorizontal: inCall > 0 ? 12 : 0,
            borderRadius: theme.android ? 20 : 12,
            flexDirection: 'row',
            gap: 6,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: inCall > 0 ? theme.success : canCall ? theme.accent : theme.surface2
          }}
        >
          <Icon
            name='phone'
            color={inCall > 0 ? theme.onSuccess : canCall ? theme.onAccent : theme.text4}
          />
          {inCall > 0 ? (
            <T size={14} weight={700} mono color={theme.onSuccess}>
              {String(inCall)}
            </T>
          ) : null}
        </Pressable>
      )}
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Room info')}
        onPress={onInfo}
        style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name='morev' color={theme.text} />
      </Pressable>
      <MenuSheet
        visible={more}
        onClose={() => setMore(false)}
        items={[
          {
            icon: 'video',
            label: inCall > 0 ? t('Join with camera') : t('Start video call'),
            disabled: !canCall,
            run: () => start(true)
          },
          ...(!secure
            ? [
                {
                  icon: 'cal',
                  label: t('Schedule a meeting'),
                  run: () => navigation.navigate('meetings.Schedule', { roomId: room.id })
                },
                {
                  icon: 'folder',
                  label: t('Files'),
                  run: () => navigation.navigate('rooms.Files', { roomId: room.id })
                }
              ]
            : [])
        ]}
      />
    </View>
  )
}
