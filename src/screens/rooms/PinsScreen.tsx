// Room info → Pinned messages: the room's pins, most recently pinned first (the desktop's pinned bar,
// chat/pins.js, as a list a phone can read at once). Each opens the room at that message; Unpin takes
// it off for everyone in the room ('pin' with pinned: false). With the privacy screen on, the words
// are hidden as in the list of rooms.
import { FlatList, Pressable, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { usePreventScreenCapture } from 'expo-screen-capture'
import * as bus from '../../worker/bus'
import { Avatar, Icon, Screen, T, TopBar } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { shortWhen } from '../../store/format'
import { nameOf, textOf, useRoom, type Room } from '../../store/rooms'
import { usePref } from '../settings/prefs'
import { useSharing } from '../../store/sharing'
import { Hidden } from './parts/Hidden'
import { useRoomId } from './parts/roomParam'

export function PinsScreen() {
  const room = useRoom(useRoomId())
  if (!room) return <Screen>{null}</Screen>
  return room.secure ? <SecurePins room={room} /> : <Pins room={room} />
}

function SecurePins({ room }: { room: Room }) {
  usePreventScreenCapture('secure-room-pins')
  return <Pins room={room} />
}

function Pins({ room }: { room: Room }) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const sharing = useSharing() // 0.0.4 item 6: held on while you share your screen
  const hidden = usePref('privacyScreen') || sharing
  const pins = room.pins.filter(
    (pin) => pin && typeof pin === 'object' && typeof pin.id === 'string'
  )
  return (
    <Screen>
      <TopBar
        back={t('Room info')}
        title={t('Pinned messages')}
        subtitle={room.name || undefined}
      />
      <FlatList
        data={pins}
        keyExtractor={(pin) => pin.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
        ListEmptyComponent={
          <T muted size={14} align='center' style={{ marginTop: 40, marginHorizontal: 20 }}>
            {t('Nothing pinned yet. Long press a message and pick Pin to keep it here.')}
          </T>
        }
        renderItem={({ item: pin }) => {
          const member = pin.from ? room.members.get(pin.from) : undefined
          const who = pin.from ? nameOf(room, pin.from) : ''
          const text = textOf({ id: pin.id, from: pin.from || '', at: pin.at || 0, text: pin.text })
          return (
            <View
              style={{
                flexDirection: 'row',
                gap: 12,
                paddingVertical: 12,
                borderBottomWidth: 1,
                borderColor: theme.border,
                alignItems: 'flex-start'
              }}
            >
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={t('Pinned message: {text}. Show it', {
                  text: hidden ? who : text
                })}
                onPress={() =>
                  navigation.navigate('chat.Chat', { roomId: room.id, messageId: pin.id })
                }
                style={({ pressed }) => ({
                  flex: 1,
                  flexDirection: 'row',
                  gap: 12,
                  backgroundColor: pressed ? theme.rowPressed : 'transparent'
                })}
              >
                <Avatar
                  name={member?.name || who}
                  look={member?.look ?? 0}
                  photo={member?.photo}
                  size={34}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <T size={14} weight={700} numberOfLines={1} style={{ flexShrink: 1 }}>
                      {who}
                    </T>
                    <T size={12} mono color={theme.text4}>
                      {shortWhen(pin.at)}
                    </T>
                  </View>
                  <Hidden on={hidden}>
                    <T size={15} numberOfLines={4} style={{ marginTop: 2 }}>
                      {text}
                    </T>
                  </Hidden>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={t('Unpin')}
                hitSlop={10}
                onPress={() =>
                  bus.send({ type: 'pin', roomId: room.id, messageId: pin.id, pinned: false })
                }
                style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name='x' size={18} color={theme.text3} />
              </Pressable>
            </View>
          )
        }}
      />
    </Screen>
  )
}
