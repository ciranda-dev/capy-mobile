import { Keyboard } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { t } from '../../../i18n'
import type { Room } from '../../../store/rooms'
import { MenuSheet } from '../../../ui'
import { MAX_FILE, type Picked } from '../lib/files'
import { fromCamera, fromFiles, fromLibrary } from '../lib/pick'
import { GIFS } from '../lib/release'
import { sizeOf } from '../lib/words'
import type { PickerTab } from './Picker'

export function AttachMenu({
  visible,
  onClose,
  room,
  thread,
  free,
  onPicked,
  onTip,
  onPicker
}: {
  visible: boolean
  onClose: () => void
  room: Room
  thread: string | null
  free: number
  onPicked: (list: Picked[]) => void
  onTip: (words: string) => void
  onPicker: (tab: PickerTab) => void
}) {
  const navigation = useNavigation<any>()
  const secure = !!room.secure

  const attach = async (what: 'camera' | 'library' | 'file') => {
    try {
      const list =
        what === 'camera'
          ? await fromCamera()
          : what === 'library'
            ? await fromLibrary(free)
            : await fromFiles()
      if (list.length) onPicked(list)
    } catch (err: any) {
      onTip(err?.message || t('That picture couldn’t be opened.'))
    }
  }

  const openPicker = (tab: PickerTab) => {
    Keyboard.dismiss()
    onPicker(tab)
  }

  return (
    <MenuSheet
      visible={visible}
      onClose={onClose}
      items={[
        {
          icon: 'camera',
          label: t('Camera'),
          hint: t('Take a photo or a video'),
          run: () => attach('camera')
        },
        { icon: 'image', label: t('Photos and videos'), run: () => attach('library') },
        {
          icon: 'doc',
          label: t('File'),
          hint: t('Up to {size}', { size: sizeOf(MAX_FILE) }),
          run: () => attach('file')
        },
        ...(!thread && !secure && !room.chatMuted && !room.banned
          ? [
              {
                icon: 'chart',
                label: t('Poll'),
                hint: t('Everyone sees who voted for what'),
                run: () => navigation.navigate('chat.Poll', { roomId: room.id })
              }
            ]
          : []),
        { icon: 'sticker', label: t('Stickers'), run: () => openPicker('Stickers') },
        ...(GIFS && !thread
          ? [{ icon: 'image', label: t('GIFs'), run: () => openPicker('GIFs') }]
          : [])
      ]}
    />
  )
}
