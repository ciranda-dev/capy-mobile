// A picture made small on this phone, as the desktop's renderer/js/ui/photo.js makes it (9.3): the
// middle square of a photo, as a WebP drawn smaller and plainer until it fits. A profile's photo
// (onboarding A4, Settings → Profile) and a room's picture (Room info → Edit, 1.0.8) are made here;
// the worker checks each one again (workers/lib/trust.js photoOf: a WebP of at most 32 KB and 512
// px a side) before it signs or sends it.
//
// API
//   pickPhoto({ from: 'library' | 'camera', sizes? })  → { url, base64 } | null (null: cancelled)
//       opens the system's picker or camera (expo-image-picker), then squarePhoto on what came
//   squarePhoto(uri, { width, height }, sizes?)        → { url, base64 }
//       the middle square of a local image, as a WebP data URL ≤ MAX_PHOTO bytes
//   MAX_PHOTO, PHOTO_SIZES, ROOM_PHOTO_SIZES
// Both throw an Error whose message is a sentence to show (already through t()).
//
// Built on expo-image-picker (launchImageLibraryAsync / launchCameraAsync) and
// expo-image-manipulator's contextual API (ImageManipulator.manipulate(uri).crop().resize(),
// renderAsync(), saveAsync({ format: SaveFormat.WEBP, compress, base64 })), as their docs show. The
// desktop's canvas.toDataURL('image/webp', quality) is that saveAsync here: `compress` is the same
// 0–1 quality.
import * as picker from 'expo-image-picker'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { t } from '../i18n'
import { opened, PickError } from './picking'

export const MAX_PHOTO = 32 * 1024 // bytes, as the worker takes them
// px, a square, small until it fits. Starts at 512 (the worker's MAX_PHOTO_SIDE)
export const PHOTO_SIZES = [512, 384, 256, 192, 128]
// A room's picture is shown at most at 96 here (Room info), so it starts smaller, as the desktop's
// room-photo.js does
export const ROOM_PHOTO_SIZES = [256, 192, 128]
const QUALITIES = [0.85, 0.7, 0.55, 0.4]

export type Photo = { url: string; base64: string }

// From the photo library or the camera; null when the person cancels. The picker opens once every
// sheet is gone, one at a time (src/lib/picking.ts)
export async function pickPhoto({
  from = 'library',
  sizes = PHOTO_SIZES
}: { from?: 'library' | 'camera'; sizes?: number[] } = {}): Promise<Photo | null> {
  const options = {
    mediaTypes: ['images'] as picker.MediaType[],
    allowsEditing: true, // the system's own crop, to a square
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

// The middle square of the image at `uri`, at the first of `sizes` (and quality) it fits at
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

// A WebP file starts with RIFF, a size, then WEBP: in base64, "UklG" (RIF) first and "RUJQ" (EBP)
// as the fourth group of four
function isWebp(base64: string) {
  return base64.startsWith('UklG') && base64.slice(12, 16) === 'RUJQ'
}
