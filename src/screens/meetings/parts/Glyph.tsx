// The few glyphs the meetings screens need that the shared icon sheet (src/ui/icons.ts) doesn't
// have: the desktop's repeat, agenda and calendar-plus (renderer/js/ui/icons.js), drawn as
// src/ui/Icon.tsx draws the others (currentColor lines, 1.8 wide, round caps). An icon that
// points somewhere is mirrored in Arabic (the desktop's css/rtl.css).
import { memo } from 'react'
import { I18nManager, View } from 'react-native'
import { SvgXml } from 'react-native-svg'
import { useTheme } from '../../../theme/theme'
import { Icon } from '../../../ui'

const GLYPHS: Record<string, string> = {
  repeat:
    '<path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  agenda:
    '<path d="M10 6h11M10 12h11M10 18h11"/><path d="M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>',
  'cal-plus':
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/>'
}

export const Glyph = memo(function Glyph({
  name,
  size = 22,
  color
}: {
  name: string
  size?: number
  color?: string
}) {
  const theme = useTheme()
  const body = GLYPHS[name]
  if (!body) return <Icon name={name} size={size} color={color} />
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
  return <SvgXml xml={xml} width={size} height={size} color={color ?? theme.text} />
})

// A chevron or arrow that points along the line: mirrored right to left
export function Pointing({
  name,
  size = 18,
  color
}: {
  name: string
  size?: number
  color?: string
}) {
  return (
    <View style={I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined}>
      <Icon name={name} size={size} color={color} />
    </View>
  )
}
