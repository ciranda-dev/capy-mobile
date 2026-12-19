// The desktop's tokens the chat needs that the phone's theme (src/theme/tokens.ts) doesn't carry:
// links (renderer/css/tokens.css --link, --link-on-accent: blue whatever the accent, 4.5:1 or more
// on what they sit on) and code (--code-*, 15.5), dark and light, copied as they are.
import { useTheme } from '../../../theme/theme'

const DARK = {
  link: '#8ab4ff',
  linkOnAccent: '#0a2f7a',
  codeBg: '#0c0a16',
  codeBorder: '#2a2640',
  codeInk: '#e6e1f5',
  codeLabel: '#a9a3c4',
  codeMineBg: 'rgba(255,255,255,0.46)',
  codeMineBorder: 'rgba(26,16,48,0.14)',
  codeMineInk: '#2a1850', // var(--accent-ink)
  // mobile.css .m.mine .quote / .mention: a shade of the bubble, in its own ink (--on-accent)
  mineShade: 'rgba(0,0,0,0.14)'
}

const LIGHT: typeof DARK = {
  link: '#1a56db',
  linkOnAccent: '#dbeaff',
  codeBg: '#f3f1f9',
  codeBorder: '#dcd7ea',
  codeInk: '#241f38',
  codeLabel: '#57516e',
  codeMineBg: 'rgba(20,8,50,0.26)',
  codeMineBorder: 'rgba(255,255,255,0.2)',
  codeMineInk: '#ffffff',
  mineShade: 'rgba(0,0,0,0.14)'
}

export function useChatColors() {
  const theme = useTheme()
  return theme.isDark ? DARK : LIGHT
}
