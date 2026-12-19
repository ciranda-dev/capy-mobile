// Room info → Edit: renaming a room (1.0.4, the desktop's chat/rename.js) and its picture (1.0.8,
// chat/room-photo.js), for its owner or an admin (a secure room's owner alone). The picture is cut
// on this phone to a small square WebP (src/lib/photo.ts) and shown as the room will look before it
// goes; Save sends what changed ('rename-room', 'set-room-photo'), and every member's app follows.
// The worker checks who may, and says why when it refuses.
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import {
  Avatar,
  Button,
  GroupHeader,
  Input,
  MenuCancel,
  MenuSeparator,
  Screen,
  Sheet,
  T,
  TopBar,
  useAfterClose
} from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { mayRun, roomLook, useRoom, onEvent } from '../../store/rooms'
import { pickPhoto, ROOM_PHOTO_SIZES, type Photo } from '../../lib/photo'
import { MAX_NAME, rename, sayError, setRoomPhoto } from './actions'
import { SheetItem } from './parts/SheetItem'
import { useRoomId } from './parts/roomParam'

export function EditRoomScreen() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const room = useRoom(useRoomId())
  const [name, setName] = useState(room?.name || '')
  // undefined: the picture as it is; null: taken off; a Photo: a new one
  const [photo, setPhoto] = useState<Photo | null | undefined>(undefined)
  const [menu, setMenu] = useState(false)
  const [problem, setProblem] = useState('')
  // a picture's row runs once the sheet is gone: the system's picker opens over the screen
  const later = useAfterClose(() => setMenu(false))
  useEffect(() => {
    if ((!room || !mayRun(room)) && navigation.canGoBack()) navigation.goBack()
  }, [room, navigation])
  // The worker refuses a rename or a picture with a sentence (who may, a name too long…)
  useEffect(
    () =>
      onEvent((event) => {
        if (event.type !== 'error' || event.roomId !== room?.id) return
        if (event.request === 'rename-room' || event.request === 'set-room-photo') {
          sayError(event.message)
        }
      }),
    [room?.id]
  )
  if (!room) return <Screen>{null}</Screen>
  const clean = name.trim()
  const renamed = !!clean && clean !== room.name
  const shown = photo === undefined ? room.photo : photo ? photo.url : null
  const changed = renamed || photo !== undefined
  const pick = async (from: 'library' | 'camera') => {
    setProblem('')
    try {
      const made = await pickPhoto({ from, sizes: ROOM_PHOTO_SIZES })
      if (made) setPhoto(made)
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err))
    }
  }
  const save = () => {
    if (renamed) rename(room, clean)
    if (photo !== undefined) setRoomPhoto(room, photo ? photo.base64 : null)
    navigation.goBack()
  }
  return (
    <Screen>
      <TopBar
        back={t('Room info')}
        title={t('Edit room')}
        actions={
          theme.ios ? (
            <Pressable
              accessibilityRole='button'
              accessibilityState={{ disabled: !changed }}
              disabled={!changed}
              onPress={save}
              hitSlop={8}
              style={{ paddingHorizontal: 6, opacity: changed ? 1 : 0.4 }}
            >
              <T weight={700} color={theme.accent}>
                {t('Save')}
              </T>
            </Pressable>
          ) : null
        }
      />
      <ScrollView keyboardShouldPersistTaps='handled' contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ alignItems: 'center', gap: 10, paddingTop: 8 }}>
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={room.photo || photo ? t('Change picture') : t('Set a picture')}
            onPress={() => setMenu(true)}
          >
            <Avatar name={clean || room.name} look={roomLook(room)} photo={shown} size={96} />
          </Pressable>
          <Pressable accessibilityRole='button' onPress={() => setMenu(true)} hitSlop={8}>
            <T weight={600} color={theme.accent}>
              {shown ? t('Change picture') : t('Set a picture')}
            </T>
          </Pressable>
          <T size={13} muted align='center' style={{ marginHorizontal: 32 }}>
            {t('Everyone in the room sees it in place of its letter.')}
          </T>
          {problem ? (
            <T
              size={13}
              color={theme.danger}
              align='center'
              style={{ marginHorizontal: 32 }}
              accessibilityRole='alert'
            >
              {problem}
            </T>
          ) : null}
        </View>
        <GroupHeader>{t('Room name')}</GroupHeader>
        <Input
          value={name}
          onChangeText={(text) => setName(text.slice(0, MAX_NAME))}
          maxLength={MAX_NAME}
          accessibilityLabel={t('Room name')}
          returnKeyType='done'
          style={{ marginHorizontal: 16 }}
        />
        <T size={13} muted style={{ marginHorizontal: 20, marginTop: 6 }}>
          {t('Everyone in the room sees the new name.')}
        </T>
        {theme.android ? (
          <View style={{ paddingHorizontal: 20, marginTop: 18 }}>
            <Button wide kind='primary' label={t('Save')} disabled={!changed} onPress={save} />
          </View>
        ) : null}
      </ScrollView>
      <Sheet visible={menu} onClose={() => setMenu(false)} onClosed={later.onClosed}>
        <SheetItem
          icon='camera'
          title={t('Take a photo')}
          onPress={() => later.after(() => pick('camera'))}
        />
        <SheetItem
          icon='image'
          title={t('Choose from library')}
          onPress={() => later.after(() => pick('library'))}
        />
        {shown ? (
          <>
            <MenuSeparator />
            <SheetItem
              icon='trash'
              danger
              title={t('Remove picture')}
              onPress={() => {
                setMenu(false)
                setPhoto(null)
              }}
            />
          </>
        ) : null}
        <MenuCancel onPress={() => setMenu(false)} />
      </Sheet>
    </Screen>
  )
}
