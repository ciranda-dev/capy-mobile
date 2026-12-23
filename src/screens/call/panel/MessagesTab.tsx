import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Pressable, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { Avatar, Button, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import * as bus from '../../../worker/bus'
import { navigate } from '../../../navigation'
import * as rooms from '../../../store/rooms'
import { noticeOf, textOf } from '../../../store/roomList'
import { timeOf } from '../../../store/format'
import * as session from '../state/session'

const SHOWN = 120
const MAX_TEXT = 4096

const seen = new Map<string, string>()
let watching: string | null = null

function newestFromOthers(room: rooms.Room | null) {
  if (!room) return null
  for (let i = room.history.length - 1; i >= 0; i--) {
    const message = room.history[i]
    if (!rooms.inMainChat(message) || rooms.isBlocked(room, message)) continue
    return message
  }
  return null
}

export function messagesWaiting() {
  const roomId = session.state.roomId
  if (!roomId || watching === roomId) return false
  const newest = newestFromOthers(rooms.getRoom(roomId))
  if (!newest) return false
  if (!seen.has(roomId)) {
    seen.set(roomId, newest.id)
    return false
  }
  return !newest.mine && newest.id > (seen.get(roomId) as string)
}

export function MessagesTab({ roomId }: { roomId: string }) {
  const theme = useTheme()
  const room = rooms.useRoom(roomId)
  useSyncExternalStore(rooms.subscribe, rooms.revision)
  const [text, setText] = useState('')
  const scroller = useRef<ScrollViewInstance>(null)
  const list = room
    ? room.history
        .filter(
          (message) =>
            rooms.inMainChat(message) &&
            !rooms.isBlocked(room, message) &&
            !(message.joined && message.mine)
        )
        .slice(-SHOWN)
    : []
  const newest = list[list.length - 1]
  useEffect(() => {
    watching = roomId
    return () => {
      watching = null
    }
  }, [roomId])
  useEffect(() => {
    if (newest) seen.set(roomId, newest.id)
    scroller.current?.scrollToEnd({ animated: false })
  }, [roomId, newest?.id])
  const send = () => {
    const words = text.trim()
    if (!words || room?.chatMuted) return
    bus.send({ type: 'add-message', roomId, text: words })
    setText('')
  }
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
        <View style={{ flex: 1 }}>
          <T size={18} weight={700} accessibilityRole='header'>
            {t('Messages')}
          </T>
          <T size={12} muted>
            {t('the room’s, encrypted end to end')}
          </T>
        </View>
        <Button small label={t('Open room')} onPress={() => navigate('chat.Chat', { roomId })} />
      </View>
      <ScrollView
        ref={scroller}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingVertical: 6, gap: 8 }}
        accessibilityLabel={t('Messages in the room')}
      >
        {list.length === 0 ? (
          <T size={14} muted>
            {t('No messages yet')}
          </T>
        ) : (
          list.map((message, i) => {
            const previous = list[i - 1]
            const grouped =
              !!previous && previous.from === message.from && !rooms.startsGroup(previous, message)
            if (rooms.isLine(message)) {
              return (
                <T key={message.id} size={12} muted align='center'>
                  {noticeOf(room as rooms.Room, message) ??
                    rooms.nameOf(room as rooms.Room, message.from) + ' ' + textOf(message)}
                </T>
              )
            }
            const author = rooms.authorOf(room as rooms.Room, message)
            const name = message.mine ? t('You') : author.name || '#' + author.tag
            return (
              <View
                key={message.id}
                style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}
              >
                <View style={{ width: 28 }}>
                  {grouped ? null : (
                    <Avatar
                      name={author.name || author.tag}
                      look={author.look ?? 0}
                      photo={(author as any).photo}
                      size={28}
                    />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  {grouped ? null : (
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'baseline' }}>
                      <T
                        size={13}
                        weight={700}
                        color={theme.lookText[(((author.look ?? 0) % 5) + 5) % 5]}
                      >
                        {name}
                      </T>
                      <T size={11} muted>
                        {timeOf(message.at)}
                      </T>
                    </View>
                  )}
                  <T
                    size={15}
                    style={{ writingDirection: 'auto' } as any}
                    selectable={!room?.secure}
                  >
                    {textOf(message)}
                  </T>
                </View>
              </View>
            )
          })
        )}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end', paddingVertical: 8 }}>
        <TextInput
          value={text}
          onChangeText={setText}
          maxLength={MAX_TEXT}
          multiline
          editable={!room?.chatMuted}
          placeholder={room?.chatMuted ? t('You’re muted in this room') : t('Message the room')}
          placeholderTextColor={theme.text4}
          accessibilityLabel={t('Message the room')}
          style={{
            flex: 1,
            minHeight: 46,
            maxHeight: 120,
            paddingHorizontal: 14,
            paddingTop: 12,
            paddingBottom: 12,
            borderRadius: 23,
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.accentBorder,
            color: theme.text,
            fontFamily: fonts[400],
            fontSize: 16,
            textAlign: 'auto'
          }}
        />
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Send')}
          accessibilityState={{ disabled: !text.trim() }}
          disabled={!text.trim()}
          onPress={send}
          style={{
            width: 46,
            height: 46,
            borderRadius: 23,
            backgroundColor: theme.accent,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: text.trim() ? 1 : 0.5
          }}
        >
          <Icon name='send' color={theme.onAccent} />
        </Pressable>
      </View>
    </View>
  )
}
