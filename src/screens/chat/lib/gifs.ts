// GIFs (9.5), peer to peer only, as the desktop's gifs.js: they come from this phone's photos and go
// to the room as files (the worker reads each by its path into the room's Hyperblobs); there is no
// GIF search and nothing is fetched from the web. The ones this identity sent from this phone are
// offered again under the picker's GIFs: kept in this phone's settings with the preview the worker
// made, and a copy of each in the app's documents, since a picked photo's file is only lent.
import { Directory, File, Paths } from 'expo-file-system'
import * as settings from '../../../store/settings'
import { getMe } from '../../../store/me'
import { onShared, type Picked } from './files'

export const GIF = 'image/gif'
const RECENT_MAX = 24
const MAX_PREVIEW = 96 * 1024 // characters, as the worker's limit

export type RecentGif = {
  path: string // file:// of the copy kept here
  name: string
  size: number
  preview: string
  width: number
  height: number
  at: number
}

export function recentGifs(): RecentGif[] {
  const key = getMe()?.key
  const all = settings.get('recentGifs') || {}
  return key && Array.isArray(all[key]) ? all[key] : []
}

function keep(list: RecentGif[]) {
  const key = getMe()?.key
  if (!key) return
  const all = { ...(settings.get('recentGifs') || {}) }
  const kept = list.slice(0, RECENT_MAX)
  // the copies that fell off the list go too
  for (const gif of (all[key] || []) as RecentGif[]) {
    if (!kept.some((other) => other.path === gif.path)) {
      try {
        new File(gif.path).delete()
      } catch {}
    }
  }
  all[key] = kept
  settings.set('recentGifs', all)
}

// A picked GIF, copied where it stays (so it can be sent again)
export function keepCopy(picked: Picked): Picked {
  try {
    const dir = new Directory(Paths.document, 'capy-gifs')
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true })
    const copy = new File(dir, Date.now() + '-' + picked.name.replace(/[^\w.-]+/g, '_'))
    new File(picked.uri).copy(copy)
    return { ...picked, uri: copy.uri }
  } catch {
    return picked
  }
}

// GIFs sent from here join Recent (once per file, newest first), with the preview the worker made
export function remember(sent: { picked: Picked; record: any }[]) {
  const gifs = sent.filter(({ picked }) => picked.type === GIF)
  if (gifs.length === 0) return
  const paths = new Set(gifs.map(({ picked }) => picked.uri))
  const fresh: RecentGif[] = gifs.map(({ picked, record }) => ({
    path: picked.uri,
    name: picked.name,
    size: picked.size,
    preview:
      typeof record?.preview === 'string' && record.preview.length <= MAX_PREVIEW
        ? record.preview
        : '',
    width: record?.width || 0,
    height: record?.height || 0,
    at: Date.now()
  }))
  keep([...fresh.reverse(), ...recentGifs().filter((gif) => !paths.has(gif.path))])
}

// A recent GIF as a file to send again, or null when its copy is gone
export function pickedOf(gif: RecentGif): Picked | null {
  try {
    const file = new File(gif.path)
    if (!file.exists) return null
    return {
      uri: gif.path,
      name: gif.name,
      size: file.size || gif.size,
      type: GIF,
      width: gif.width,
      height: gif.height
    }
  } catch {
    return null
  }
}

let wired = false
export function wire() {
  if (wired) return
  wired = true
  onShared((job) => remember(job.items))
}
