import * as picker from 'expo-image-picker'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { t } from '../i18n'
import { opened, PickError } from './picking'

export const MAX_PHOTO = 32 * 1024
export const PHOTO_SIZES = [512, 384, 256, 192, 128]
export const ROOM_PHOTO_SIZES = [256, 192, 128]
const QUALITIES = [0.85, 0.7, 0.55, 0.4]

export type Photo = { url: string; base64: string }

export async function pickPhoto({
  from = 'library',
  sizes = PHOTO_SIZES
}: { from?: 'library' | 'camera'; sizes?: number[] } = {}): Promise<Photo | null> {
  const options = {
    mediaTypes: ['images'] as picker.MediaType[],
    allowsEditing: true,
    aspect: [1, 1] as [number, number],
    quality: 1
  }
  const result = await opened(
    from === 'camera' ? 'camera' : 'photo picker',
    async () => {
      if (from === 'camera') {
        const allowed = await picker.requestCameraPermissionsAsync()
        if (!allowed.granted) {
          throw new PickError(t('Capy can’t use the camera. Allow it in Settings.'))
        }
        return picker.launchCameraAsync(options)
      }
      return picker.launchImageLibraryAsync(options)
    },
    () =>
      from === 'camera'
        ? t("Couldn't open the camera.")
        : t('Capy couldn’t open your photos. Try again.')
  )
  if (!result || result.canceled || !result.assets?.length) return null
  const asset = result.assets[0]
  return squarePhoto(asset.uri, { width: asset.width, height: asset.height }, sizes)
}

export async function squarePhoto(
  uri: string,
  { width, height }: { width: number; height: number },
  sizes = PHOTO_SIZES
): Promise<Photo> {
  if (!(width > 0) || !(height > 0)) throw new Error(t('That picture couldn’t be opened.'))
  const side = Math.min(width, height)
  const crop = {
    originX: Math.floor((width - side) / 2),
    originY: Math.floor((height - side) / 2),
    width: side,
    height: side
  }
  for (const size of sizes) {
    let image
    try {
      image = await ImageManipulator.manipulate(uri)
        .crop(crop)
        .resize({ width: size, height: size })
        .renderAsync()
    } catch {
      throw new Error(t('That picture couldn’t be opened.'))
    }
    for (const quality of QUALITIES) {
      const saved = await image.saveAsync({
        format: SaveFormat.WEBP,
        compress: quality,
        base64: true
      })
      const base64 = saved.base64 || ''
      if (!base64 || !isWebp(base64)) {
        throw new Error(t('This system can’t make WebP pictures.'))
      }
      if ((base64.length * 3) / 4 <= MAX_PHOTO) {
        return { url: 'data:image/webp;base64,' + base64, base64 }
      }
    }
  }
  throw new Error(t('That picture has too much detail to make small enough. Try a plainer one.'))
}

function isWebp(base64: string) {
  return base64.startsWith('UklG') && base64.slice(12, 16) === 'RUJQ'
}
