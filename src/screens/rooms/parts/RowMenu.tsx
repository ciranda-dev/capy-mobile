// A room's menu from its row's long press (the desktop's sidebar.js roomMenu, as the design's B1
// puts it on a phone: Pin, Mute, Mark read, Leave room). A sheet with the drag handle on both
// platforms, as the message actions' sheet (B4) is.
import { View } from 'react-native'
import { MenuCancel, MenuSeparator, Sheet, T } from '../../../ui'
import { t } from '../../../i18n'
import {
  isMuted,
  isPinnedRoom,
  markRead,
  setMuted,
  setPinnedRoom,
  unreadCount,
  type Room
} from '../../../store/rooms'
import { confirmLeave } from '../actions'
import { SheetItem } from './SheetItem'
import { RoomAvatar } from './RoomAvatar'

export function RowMenu({ room, onClose }: { room: Room | null; onClose: () => void }) {
  const pinned = room ? isPinnedRoom(room) : false
  const muted = room ? isMuted(room) : false
  const unread = room ? unreadCount(room) : 0
  const run = (fn: () => void) => () => {
    onClose()
    fn()
  }
  return (
    <Sheet visible={!!room} onClose={onClose}>
      {room ? (
        <View>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingHorizontal: 4,
              paddingBottom: 8
            }}
          >
            <RoomAvatar room={room} size={34} />
            <T weight={700} numberOfLines={1} style={{ flex: 1 }}>
              {room.name}
            </T>
          </View>
          <SheetItem
            icon='pin'
            title={pinned ? t('Unpin') : t('Pin to top')}
            onPress={run(() => setPinnedRoom(room, !pinned))}
          />
          <SheetItem
            icon={muted ? 'bell' : 'bell-off'}
            title={muted ? t('Unmute notifications') : t('Mute notifications')}
            onPress={run(() => setMuted(room, !muted))}
          />
          {unread > 0 ? (
            <SheetItem
              icon='check2'
              title={t('Mark as read')}
              onPress={run(() => markRead(room))}
            />
          ) : null}
          {room.secure ? null : (
            <>
              <MenuSeparator />
              <SheetItem
                icon='logout'
                title={t('Leave room')}
                danger
                // the confirm waits for this sheet to go: iOS shows no modal over a closing one
                onPress={run(() => setTimeout(() => confirmLeave(room), 400))}
              />
            </>
          )}
          <MenuCancel onPress={onClose} />
        </View>
      ) : null}
    </Sheet>
  )
}
