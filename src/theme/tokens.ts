// Capy's tokens, the values of the mobile design's mobile.css (copied there from the desktop's
// renderer/css/tokens.css: dark and light, lavender accent), so the phone is the same product.
// Sizes are the CSS pixels of the design's 393×852 iPhone frame, which are iOS points.

export const dark = {
  bg: '#0a0912',
  panel: '#0f0d1a',
  sidebar: '#100f1a',
  chatPattern: '#c4b5fd',
  chatGlowA: 'rgba(42,29,92,0.55)',
  chatGlowB: 'rgba(58,31,77,0.45)',
  surface: '#14121f',
  surfaceRaised: '#17152a',
  surface2: '#1c1a2b',
  surfaceSelected: '#241c3d',
  border: '#221f33',
  borderStrong: '#2a2640',
  borderMuted: '#3a3550',
  text: '#ece9f7',
  text2: '#c9c3e2',
  text3: '#a9a3c4',
  text4: '#8e88a8',
  accent: '#c7a6ff',
  accentRgb: '199,166,255',
  accentHover: '#e2ccff',
  accentLight: '#e6d6ff',
  accentStrong: '#9b6cf0',
  accentDeep: '#a77ef0',
  accentInk: '#2a1850',
  accentSoft: '#2a1850',
  accentBorder: '#4a3a7a',
  onAccent: '#1a1030',
  // The two ticks of a message that was seen, on your own bubble (0.0.4 item 8): that bubble is the
  // accent, so they take the other theme's (its strong tone by night, on the pale bubble; its accent
  // by day, on the solid one), which shows on it apart from the bubble's own ink
  tickSeen: '#5a2fc0',
  success: '#5fd4a0',
  successSoft: '#123326',
  successBorder: '#2f7a5a',
  warning: '#f2c47a',
  warningSoft: '#2b1d05',
  danger: '#ff8f8f',
  dangerStrong: '#e5484d',
  dangerSoft: '#1d1018',
  dangerBorder: '#4a2430',
  onSuccess: '#082417',
  looks: ['#c7a6ff', '#7fd8b4', '#f2c47a', '#8cc8ff', '#ff9ec4'],
  lookText: ['#c7a6ff', '#7fd8b4', '#f2c47a', '#8cc8ff', '#ff9ec4'],
  avatarInk: '#1a1030',
  connGood: '#7fd99a',
  connGoodSoft: '#15291e',
  connFair: '#f2c47a',
  connFairSoft: '#2b2108',
  connPoor: '#ff8f8f',
  connPoorSoft: '#2a1519',
  dim: 'rgba(5,4,12,0.55)',
  // the onboarding's sky (mobile.css .onb) and its quest card
  onbTop: '#2a1d5c',
  onbA: '#0a0912',
  onbB: '#120d2a',
  onbC: '#1c1240',
  quest: 'rgba(20,18,31,0.92)',
  langs: 'rgba(20,18,31,0.85)',
  patternOpacity: 0.55,
  // The controls' standard (1.0.12, 16.7: the desktop's buttons-1012/css/tokens-add.css, the
  // phone's M6): every fill opaque, the ways out quiet, a destructive act a tonal red, solid red
  // and green only on a call. The primary's pressed and off fills follow the accent (controls())
  btnPrimaryBgActive: '#9b6cf0',
  btnPrimaryBgOff: '#2b2544',
  btnPrimaryInkOff: '#8e88a8',
  btn2Bg: '#252237',
  btn2BgActive: '#1f1d2e',
  btn2Line: '#3a3550',
  btn2BgOff: '#1a1827',
  btn2LineOff: '#2a2640',
  btn2InkOff: '#8e88a8',
  btnQuietInk: '#c9c3e2',
  btnQuietInkOff: '#8e88a8',
  btnDangerBg: '#3a1a22',
  btnDangerBgActive: '#2e1419',
  btnDangerLine: '#6b2b38',
  btnDangerInk: '#ffa3a3',
  btnDangerBgOff: '#241419',
  btnDangerInkOff: '#8a5c62',
  btnHangupBg: '#e5484d',
  btnHangupBgActive: '#cf3f44',
  btnHangupInk: '#ffffff',
  btnJoinBg: '#5fd4a0',
  btnJoinBgActive: '#45bf8a',
  btnJoinInk: '#082417',
  btnStageBg: '#252237',
  btnStageBgActive: '#332f4a',
  btnStageInk: '#ece9f7',
  // a row, a list cell or a menu's row while a finger is on it: a fill, never a fade (M6·b2)
  rowPressed: '#1f1d2e',
  inputBg: '#0f0d1a',
  inputLine: '#2a2640',
  segTrack: '#15131f',
  segLine: '#221f33',
  segOnBg: '#2b2840',
  scheme: 'dark' as 'dark' | 'light'
}

export type Palette = typeof dark

export const light: Palette = {
  ...dark,
  bg: '#f6f5fa',
  panel: '#efedf6',
  sidebar: '#f1eff7',
  chatPattern: '#6d5bd0',
  chatGlowA: 'rgba(108,63,208,0.08)',
  chatGlowB: 'rgba(108,63,208,0.05)',
  surface: '#ffffff',
  surfaceRaised: '#fbfaff',
  surface2: '#ebe8f4',
  surfaceSelected: '#e9e2fa',
  border: '#e2dfec',
  borderStrong: '#d4d0e2',
  borderMuted: '#bdb7d1',
  text: '#1d1a2b',
  text2: '#3d3853',
  text3: '#57516e',
  text4: '#676180',
  accent: '#6c3fd0',
  accentRgb: '108,63,208',
  accentHover: '#5a2fc0',
  accentLight: '#5a2fc0',
  accentStrong: '#5a2fc0',
  accentDeep: '#a77ef0',
  accentInk: '#2a1850',
  accentSoft: '#efe9fb',
  accentBorder: '#cbbcef',
  onAccent: '#ffffff',
  tickSeen: '#c7a6ff',
  success: '#1a7a50',
  successSoft: '#e3f4ea',
  successBorder: '#a6d9bf',
  warning: '#8a5a00',
  warningSoft: '#fdf1dc',
  danger: '#c4323d',
  dangerStrong: '#d93a43',
  dangerSoft: '#fde9eb',
  dangerBorder: '#f1b9bf',
  onSuccess: '#ffffff',
  lookText: ['#6c3fd0', '#167a55', '#8a5a00', '#1f6fbf', '#b8336a'],
  connGood: '#1a7a50',
  connGoodSoft: '#e3f4ea',
  connFair: '#8a5a00',
  connFairSoft: '#fdf1dc',
  connPoor: '#c4323d',
  connPoorSoft: '#fde9eb',
  quest: 'rgba(255,255,255,0.9)',
  langs: 'rgba(20,18,31,0.85)', // the first run's sky stays the night one in both themes
  patternOpacity: 0.35,
  btnPrimaryBgActive: '#57339f',
  btnPrimaryBgOff: '#e4dbf8',
  btnPrimaryInkOff: '#676180',
  btn2Bg: '#ebe8f4',
  btn2BgActive: '#d6d1e6',
  btn2Line: '#d4d0e2',
  btn2BgOff: '#f3f1f8',
  btn2LineOff: '#e2dfec',
  btn2InkOff: '#676180',
  btnQuietInk: '#3d3853',
  btnQuietInkOff: '#676180',
  btnDangerBg: '#fde9eb',
  btnDangerBgActive: '#f1c4c9',
  btnDangerLine: '#f1b9bf',
  btnDangerInk: '#b8232f',
  btnDangerBgOff: '#fbf0f1',
  btnDangerInkOff: '#d08a90',
  btnJoinBg: '#1a7a50',
  btnJoinBgActive: '#115a3d',
  btnJoinInk: '#ffffff',
  // the stage stays dark by day: video is dark
  btnStageBg: '#2a2640',
  btnStageBgActive: '#3a3550',
  btnStageInk: '#ece9f7',
  rowPressed: '#e4e0ef',
  inputBg: '#ffffff',
  inputLine: '#d4d0e2',
  segTrack: '#ebe8f4',
  segLine: '#e2dfec',
  segOnBg: '#ffffff',
  scheme: 'light'
}

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 }

// Figtree and JetBrains Mono, the desktop's fonts (renderer/fonts), as static faces: iOS can't
// load the desktop's variable woff2, so the same families come as TTFs from @expo-google-fonts
export const fonts = {
  400: 'Figtree_400Regular',
  500: 'Figtree_500Medium',
  600: 'Figtree_600SemiBold',
  700: 'Figtree_700Bold',
  800: 'Figtree_800ExtraBold',
  mono500: 'JetBrainsMono_500Medium',
  mono600: 'JetBrainsMono_600SemiBold',
  arabic400: 'NotoSansArabic_400Regular',
  arabic700: 'NotoSansArabic_700Bold'
}

export type Weight = 400 | 500 | 600 | 700 | 800

// The desktop's five accents (Settings → Appearance, renderer/css/tokens.css data-accent 0-4):
// Lavender (the tokens above), Mint, Amber, Sky, Rose. Dark and light each have their own; the soft,
// border and selected tones are the desktop's color-mix(in oklab, accent N%, bg or surface)
export const ACCENT_NAMES = ['Lavender', 'Mint', 'Amber', 'Sky', 'Rose']

const ACCENTS_DARK = [
  null,
  {
    accent: '#7fd8b4',
    accentRgb: '127,216,180',
    accentHover: '#a6e8cd',
    accentLight: '#c9f2e1',
    accentStrong: '#3fb489',
    accentDeep: '#4fbf94',
    accentInk: '#0d3326',
    onAccent: '#0a2219'
  },
  {
    accent: '#f2c47a',
    accentRgb: '242,196,122',
    accentHover: '#f7d9a4',
    accentLight: '#fbe7c4',
    accentStrong: '#d99a3a',
    accentDeep: '#e0a64e',
    accentInk: '#3d2806',
    onAccent: '#2b1d05'
  },
  {
    accent: '#8cc8ff',
    accentRgb: '140,200,255',
    accentHover: '#b5dcff',
    accentLight: '#d3eaff',
    accentStrong: '#4a9ae6',
    accentDeep: '#5aa5ee',
    accentInk: '#0b2a4a',
    onAccent: '#0a1d33'
  },
  {
    accent: '#ff9ec4',
    accentRgb: '255,158,196',
    accentHover: '#ffc2da',
    accentLight: '#ffd9e8',
    accentStrong: '#e5608f',
    accentDeep: '#ec76a0',
    accentInk: '#4a1029',
    onAccent: '#33091c'
  }
]
const ACCENTS_LIGHT = [
  null,
  {
    accent: '#0f7a58',
    accentRgb: '15,122,88',
    accentHover: '#0b6448',
    accentLight: '#0b6448',
    accentStrong: '#0b6448',
    accentDeep: '#4fbf94',
    accentInk: '#0d3326'
  },
  {
    accent: '#9a5b00',
    accentRgb: '154,91,0',
    accentHover: '#804b00',
    accentLight: '#804b00',
    accentStrong: '#804b00',
    accentDeep: '#e0a64e',
    accentInk: '#3d2806'
  },
  {
    accent: '#1c6fc4',
    accentRgb: '28,111,196',
    accentHover: '#165da6',
    accentLight: '#165da6',
    accentStrong: '#165da6',
    accentDeep: '#5aa5ee',
    accentInk: '#0b2a4a'
  },
  {
    accent: '#c2336f',
    accentRgb: '194,51,111',
    accentHover: '#a3285c',
    accentLight: '#a3285c',
    accentStrong: '#a3285c',
    accentDeep: '#ec76a0',
    accentInk: '#4a1029'
  }
]

export function withAccent(base: Palette, index: number): Palette {
  const accent = (base.scheme === 'dark' ? ACCENTS_DARK : ACCENTS_LIGHT)[index]
  if (!accent) return base
  const other = (base.scheme === 'dark' ? ACCENTS_LIGHT : ACCENTS_DARK)[index]
  const next = {
    ...base,
    ...accent,
    tickSeen: other ? (base.scheme === 'dark' ? other.accentStrong : other.accent) : base.tickSeen,
    accentSoft: mixOklab(accent.accent, base.bg, 0.16),
    accentBorder: mixOklab(accent.accent, base.bg, 0.38),
    surfaceSelected: mixOklab(accent.accent, base.surface, 0.15)
  }
  return { ...next, ...controls(next) }
}

// The primary's fills that read the accent in use (tokens-add.css): pressed, the accent's strong
// tone by night and the accent darkened by day; off, the accent mixed into the surface
function controls(p: Palette) {
  return p.scheme === 'dark'
    ? {
        btnPrimaryBgActive: p.accentStrong,
        btnPrimaryBgOff: mixOklab(p.accent, p.surface, 0.22)
      }
    : {
        btnPrimaryBgActive: mixOklab(p.accent, '#000000', 0.82),
        btnPrimaryBgOff: mixOklab(p.accent, '#ffffff', 0.16)
      }
}

// CSS color-mix(in oklab, a p, b): https://www.w3.org/TR/css-color-5/#color-mix
function mixOklab(a: string, b: string, p: number) {
  const x = toOklab(a)
  const y = toOklab(b)
  return fromOklab(x.map((v, i) => v * p + y[i] * (1 - p)) as [number, number, number])
}

function toOklab(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  }
  const r = lin((n >> 16) & 255)
  const g = lin((n >> 8) & 255)
  const bl = lin(n & 255)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  ]
}

function fromOklab([L, A, B]: [number, number, number]) {
  const l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3)
  const m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3)
  const s = Math.pow(L - 0.0894841775 * A - 1.291485548 * B, 3)
  const gamma = (v: number) => {
    const c = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055
    return Math.round(Math.min(1, Math.max(0, c)) * 255)
  }
  const r = gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)
  const g = gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)
  const b = gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
  return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')
}
