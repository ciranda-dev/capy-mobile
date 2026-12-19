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
  codeMineInk: '#2a1850',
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
