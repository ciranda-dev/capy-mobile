// Picking what to share (7.2): photos and videos from the library or the camera (expo-image-picker:
// launchImageLibraryAsync / launchCameraAsync, as its docs show), any file (expo-document-picker:
// getDocumentAsync, copied to the cache so the worker can read it by its path), and GIFs from the
// photos (9.5). Each becomes a Picked the files' queue sends; what doesn't fit is said, in the
// desktop's words where it has them. Each picker opens once every sheet is gone and one at a time
// (src/ui/present.ts: on iOS a picker asked for while the "+" menu still slid away never showed,
// and the file picker then refused every later pick); a picker that fails says so in a plain
// sentence, and what the system said goes only to the error log (redacted, for reports).
import { File } from 'expo-file-system'
import { t } from '../../../i18n'
import { opened, PickError } from '../../../lib/picking'
import { DocumentPicker, ImagePicker } from '../parts/native'
import { MAX_FILE, MAX_FILES, type Picked } from './files'
import { GIF } from './gifs'
import { sizeOf } from './words'

export type Picks = { picked: Picked[]; problems: string[] }

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov'
}

function stamp() {
  const [day, time] = new Date().toISOString().slice(0, 19).replace(/:/g, '.').split('T')
  return { day, time }
}

function sizeOfFile(uri: string, size?: number | null) {
  if (Number.isFinite(size) && (size as number) > 0) return size as number
  try {
    return new File(uri).size || 0
  } catch {
    return 0
  }
}

// Files that fit, and what's said about the ones that don't (the desktop's addFiles)
export function fit(list: Picked[], already = 0): Picks {
  const picked: Picked[] = []
  const problems: string[] = []
  for (const file of list) {
    if (already + picked.length >= MAX_FILES) {
      problems.push(
        t("A message takes up to {max} files, so {name} wasn't added.", {
          max: MAX_FILES,
          name: file.name
        })
      )
      break
    }
    if (file.size > MAX_FILE) {
      // over MAX_FILE (10 MB) a file is a big one (13.20), which only a computer sends
      problems.push(
        t('{name} is over {size}, which only Capy on a computer can send.', {
          name: file.name,
          size: sizeOf(MAX_FILE)
        })
      )
      continue
    }
    picked.push(file)
  }
  return { picked, problems: problems.slice(0, 2) }
}

function fromAsset(asset: any): Picked {
  const type: string = asset.mimeType || (asset.type === 'video' ? 'video/mp4' : 'image/jpeg')
  const { day, time } = stamp()
  const name: string =
    asset.fileName ||
    String(asset.uri || '')
      .split('/')
      .pop() ||
    t('Photo {day} at {time}', { day, time }) + '.' + (EXT[type] || 'jpg')
  return {
    uri: asset.uri,
    name,
    size: sizeOfFile(asset.uri, asset.fileSize),
    type,
    width: asset.width || undefined,
    height: asset.height || undefined,
    duration: asset.duration ? asset.duration / 1000 : undefined
  }
}

// Photos and videos from the library, as many as a message takes
export async function fromLibrary(left = MAX_FILES): Promise<Picked[]> {
  const result = await opened(
    'photo picker',
    () =>
      ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        selectionLimit: Math.max(1, left),
        quality: 1,
        // a GIF stays a GIF, a photo isn't made into another kind (iOS 14+)
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current
      }),
    () => t('Capy couldn’t open your photos. Try again.')
  )
  if (!result || result.canceled) return []
  return result.assets.map(fromAsset)
}

// A photo or a video from the camera, as the system's camera takes it
export async function fromCamera(): Promise<Picked[]> {
  const result = await opened(
    'camera',
    async () => {
      const allowed = await ImagePicker.requestCameraPermissionsAsync()
      if (!allowed.granted) {
        throw new PickError(t('Capy can’t use the camera. Allow it in Settings.'))
      }
      return ImagePicker.launchCameraAsync({
        mediaTypes: ['images', 'videos'],
        quality: 0.9,
        videoMaxDuration: 120
      })
    },
    () => t("Couldn't open the camera.")
  )
  if (!result || result.canceled) return []
  return result.assets.map(fromAsset)
}

// Any file
export async function fromFiles(): Promise<Picked[]> {
  const result = await opened(
    'file picker',
    () => DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true }),
    () => t('Capy couldn’t open your files. Try again.')
  )
  if (!result || result.canceled) return []
  return result.assets.map((asset: any) => ({
    uri: asset.uri,
    name: asset.name || String(asset.uri).split('/').pop() || t('file'),
    size: sizeOfFile(asset.uri, asset.size),
    type: asset.mimeType || 'application/octet-stream'
  }))
}

// GIFs from the photos: only the GIFs of what was picked go
export async function gifsFromLibrary(): Promise<Picks> {
  const result = await opened(
    'gif picker',
    () =>
      ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: MAX_FILES,
        quality: 1,
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current
      }),
    () => t('Capy couldn’t open your photos. Try again.')
  )
  if (!result || result.canceled) return { picked: [], problems: [] }
  const all = result.assets.map(fromAsset)
  const gifs = all.filter((file) => file.type === GIF || /\.gif$/i.test(file.name))
  const picks = fit(gifs.map((file) => ({ ...file, type: GIF })))
  if (gifs.length < all.length) picks.problems.unshift(t('Only GIFs go from here.'))
  return picks
}
