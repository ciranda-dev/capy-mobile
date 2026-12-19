import { useEffect, useRef, useState } from 'react'
import { Image } from 'react-native'
import { File, Paths } from 'expo-file-system'
import * as bus from '../../../worker/bus'
import * as settings from '../../../store/settings'
import { squarePhoto } from '../../../lib/photo'
import { firstLink } from './links'

const WAIT = 600
const THUMB_SIZES = [192, 144, 96]
const textOf = (value: unknown, max: number) =>
  typeof value === 'string' ? value.slice(0, max) : ''

export type SentCard = {
  url: string
  title: string
  description?: string
  siteName?: string
  image?: string
}

type State = {
  roomId: string
  url: string
  card: SentCard | null
  thumb: string | null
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
    return null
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
          if (current.current?.url !== url) return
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
    drop() {
      if (state) dropped.current.add(state.url)
      setState(null)
    },
    clear() {
      setState(null)
    },
    previewFor(sent: string) {
      if (!state?.card || state.roomId !== roomId) return undefined
      return firstLink(sent) === state.url ? state.card : undefined
    }
  }
}
