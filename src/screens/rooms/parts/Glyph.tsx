// Icons the rooms area needs that the shared set (src/ui/icons.ts) doesn't have yet, drawn the same
// way (24 grid, currentColor lines 1.8 wide, round caps), from the desktop's renderer/js/ui/icons.js.
// Any other name falls through to the shared Icon.
import { memo } from 'react'
import { I18nManager, View } from 'react-native'
import { SvgXml } from 'react-native-svg'
import { Icon } from '../../../ui'
import { useTheme } from '../../../theme/theme'

const EXTRA: Record<string, string> = {
  'bell-off': '<path d="M9 5.5A6 6 0 0 1 18 11v4M6 11v5l-2 2h14M10 20a2 2 0 0 0 4 0M3 3l18 18"/>',
  message:
    '<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4v-4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  'chev-u': '<path d="M6 15l6-6 6 6"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  'mic-x':
    '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M3 3l18 18"/>'
}

const DIRECTIONAL = new Set(['chev-r', 'chev-l', 'arrow-l', 'send', 'reply'])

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
  const body = EXTRA[name]
  // icons that point somewhere turn round right to left (the desktop's css/rtl.css)
  if (!body && I18nManager.isRTL && DIRECTIONAL.has(name)) {
    return (
      <View style={{ transform: [{ scaleX: -1 }] }}>
        <Icon name={name} size={size} color={color} />
      </View>
    )
  }
  if (!body) return <Icon name={name} size={size} color={color} />
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
  return <SvgXml xml={xml} width={size} height={size} color={color ?? theme.text} />
})
