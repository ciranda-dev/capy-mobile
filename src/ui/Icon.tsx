import { memo } from 'react'
import { SvgXml } from 'react-native-svg'
import { ICONS } from './icons'
import { useTheme } from '../theme/theme'

type Props = {
  name: string
  size?: number // 22 (svg.i) or 18 (svg.i.s)
  color?: string
  strokeWidth?: number
  fill?: boolean // svg.i.f: filled with the colour, no stroke
}

// One of the mockup's icons (src/ui/icons.ts), in the text colour unless told otherwise
export const Icon = memo(function Icon({ name, size = 22, color, strokeWidth = 1.8, fill }: Props) {
  const theme = useTheme()
  const icon = ICONS[name === 'share' ? (theme.android ? 'share-android' : 'share-ios') : name]
  if (!icon) return null
  const paint = fill
    ? 'fill="currentColor" stroke="none"'
    : `fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"`
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${icon.viewBox}" ${paint}>${icon.body}</svg>`
  return <SvgXml xml={xml} width={size} height={size} color={color ?? theme.text} />
})
