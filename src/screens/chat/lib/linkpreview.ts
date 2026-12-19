// Link previews (13.17), as the desktop's linkpreview.js makes them: a link typed in the composer
// gets a card over the field. The phone only names the link to the worker ('link-preview'), which
// fetches the page (Capy's one web request, the sender's worker only) and answers the card; its
// picture, whose bytes the worker fetched, is made a small square WebP here as a profile photo is
// (src/lib/photo.ts squarePhoto), and the card goes with the message, in its sealed box. × drops
// it for that link. None in a secure room, none with Settings → Privacy → Link previews off.
import { useEffect, useRef, useState } from 'react'
import { Image } from 'react-native'
import { File, Paths } from 'expo-file-system'
import * as bus from '../../../worker/bus'
import * as settings from '../../../store/settings'
import { squarePhoto } from '../../../lib/photo'
import { firstLink } from './links'

const WAIT = 600 // ms of no typing before a link is looked at
const THUMB_SIZES = [192, 144, 96] // the desktop's square thumbnail sizes
const textOf = (value: unknown, max: number) =>
  typeof value === 'string' ? value.slice(0, max) : ''

export type SentCard = {
  url: string
  title: string
  description?: string
  siteName?: string
  image?: string // base64 of the WebP
}

type State = {
  roomId: string
  url: string
  card: SentCard | null // null while it's coming
  thumb: string | null // the WebP as a data: URL, for the bar
}

function sizeOf(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) =>
    Image.getSize(uri, (width, height) => resolve({ width, height }), reject)
  )
}

async function thumbOf(image: { base64?: string; type?: string }) {
  if (typeof image?.base64 !== 'string' || !image.base64) return null
  const ext = String(image.type || '').split('/')[1] || 'img'
  const file = new File(Paths.cache, 'capy-link-' + Date.now() + '.' + ext.replace(/\W/g, ''))
  try {
    file.write(image.base64, { encoding: 'base64' })
    const made = await squarePhoto(file.uri, await sizeOf(file.uri), THUMB_SIZES)
    return made
  } catch {
    return null // a card without its picture
  } finally {
    try {
      file.delete()
    } catch {}
  }
}

export function useLinkPreview(roomId: string, text: string, off: boolean) {
  const [state, setState] = useState<State | null>(null)
  const dropped = useRef(new Set<string>())
  const current = useRef<State | null>(null)
  current.current = state

  useEffect(() => {
    dropped.current = new Set()
    setState(null)
  }, [roomId])

  useEffect(() => {
    const timer = setTimeout(() => {
      const url = firstLink(text)
      if (off || settings.get('linkPreviews') === false || !url || dropped.current.has(url)) {
        if (current.current && current.current.url !== url) setState(null)
        return
      }
      const same = current.current?.url === url && current.current?.roomId === roomId
      if (same) return
      setState({ roomId, url, card: null, thumb: null })
      bus
        .request(
          { type: 'link-preview', roomId, url },
          (reply) => reply.type === 'link-preview' && reply.roomId === roomId && reply.url === url
        )
        .then(async (reply) => {
          const preview = reply.preview
          if (current.current?.url !== url) return
          if (!preview || typeof preview !== 'object') {
            setState(null)
            return
          }
          const card: SentCard = { url, title: textOf(preview.title, 400) }
          if (preview.description) card.description = textOf(preview.description, 600)
          if (preview.siteName) card.siteName = textOf(preview.siteName, 200)
          const made = preview.image ? await thumbOf(preview.image) : null
          if (made) card.image = made.base64
          if (current.current?.url !== url) return // the link changed meanwhile
          setState({ roomId, url, card, thumb: made?.url ?? null })
        })
        .catch(() => {
          if (current.current?.url === url) setState(null)
        })
    }, WAIT)
    return () => clearTimeout(timer)
  }, [text, roomId, off])

  return {
    state,
    // × on the bar: no card for that link, while this room is open
    drop() {
      if (state) dropped.current.add(state.url)
      setState(null)
    },
    // after a send
    clear() {
      setState(null)
    },
    // what the message being sent carries: the card of the link still in its text, or nothing
    previewFor(sent: string) {
      if (!state?.card || state.roomId !== roomId) return undefined
      return firstLink(sent) === state.url ? state.card : undefined
    }
  }
}
