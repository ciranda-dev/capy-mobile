// only a name travels: nothing a peer sent is ever drawn as SVG
import { memo } from 'react'
import { SvgXml } from 'react-native-svg'
import { capyOf } from '../data/capy'
import { stickerOf } from '../data/stickers'

export const CapyArt = memo(function CapyArt({ id, size }: { id: string; size: number }) {
  const item = capyOf(id)
  if (!item?.art) return null
  return <SvgXml xml={item.art} width={size} height={size} />
})

export const StickerArt = memo(function StickerArt({ id, size }: { id: string; size: number }) {
  const sticker = stickerOf(id)
  if (!sticker) return null
  return <SvgXml xml={sticker.svg} width={size} height={size} />
})

export function capyIdOf(emoji: string) {
  return typeof emoji === 'string' && emoji.startsWith('capy:') ? emoji.slice(5) : null
}
