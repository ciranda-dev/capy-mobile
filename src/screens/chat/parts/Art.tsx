// Capy's own art, drawn with react-native-svg from the desktop's data (renderer/js/data): the 50
// Capy emoji (10.12, `:capy-laugh:` in a text, `capy:laugh` in a reaction) and the capybara
// stickers (10.13, a message's `sticker` names one). Only a name travels; the art is in every Capy,
// and nothing a peer sent is ever drawn as SVG.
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

// A reaction's emoji: one of Capy's (`capy:<id>`) or the id, null for a plain emoji
export function capyIdOf(emoji: string) {
  return typeof emoji === 'string' && emoji.startsWith('capy:') ? emoji.slice(5) : null
}
