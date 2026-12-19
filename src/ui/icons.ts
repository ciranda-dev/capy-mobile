// Capy's icons: the symbol sheet of the mobile design, drawn with react-native-svg.
// Lines in currentColor, 1.8 wide, round caps (mobile.css svg.i); a few are filled. Generated from
// the mockup by hand-run script; add an icon by adding its symbol here.
export const ICONS: Record<string, { viewBox: string; body: string }> = {
  'chev-l': { viewBox: '0 0 24 24', body: '<path d="M15 5l-7 7 7 7"/>' },
  'chev-r': { viewBox: '0 0 24 24', body: '<path d="M9 5l7 7-7 7"/>' },
  'chev-d': { viewBox: '0 0 24 24', body: '<path d="M6 9l6 6 6-6"/>' },
  'arrow-l': { viewBox: '0 0 24 24', body: '<path d="M19 12H5M11 6l-6 6 6 6"/>' },
  phone: {
    viewBox: '0 0 24 24',
    body: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>'
  },
  hangup: {
    viewBox: '0 0 24 24',
    body: '<path d="M3 13c5-5 13-5 18 0l-2.5 2.5-3-1.5v-2.5a9 9 0 0 0-7 0V14l-3 1.5z" fill="currentColor" stroke="none"/>'
  },
  video: {
    viewBox: '0 0 24 24',
    body: '<rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 11l5-3v8l-5-3"/>'
  },
  'video-off': {
    viewBox: '0 0 24 24',
    body: '<rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 11l5-3v8l-5-3M3 3l18 18"/>'
  },
  mic: {
    viewBox: '0 0 24 24',
    body: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'
  },
  'mic-off': {
    viewBox: '0 0 24 24',
    body: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M3 3l18 18"/>'
  },
  people: {
    viewBox: '0 0 24 24',
    body: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 19a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 13a6 6 0 0 1 3.5 6"/>'
  },
  search: { viewBox: '0 0 24 24', body: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>' },
  plus: { viewBox: '0 0 24 24', body: '<path d="M12 5v14M5 12h14"/>' },
  link: {
    viewBox: '0 0 24 24',
    body: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'
  },
  qr: {
    viewBox: '0 0 24 24',
    body: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v2M17 20h3M14 20h1"/>'
  },
  gear: {
    viewBox: '0 0 24 24',
    body: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'
  },
  bell: {
    viewBox: '0 0 24 24',
    body: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>'
  },
  shield: { viewBox: '0 0 24 24', body: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>' },
  key: {
    viewBox: '0 0 24 24',
    body: '<circle cx="8" cy="14" r="4"/><path d="M11 11l9-9M16 6l2 2M14 8l2 2"/>'
  },
  device: {
    viewBox: '0 0 24 24',
    body: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18h2"/>'
  },
  laptop: {
    viewBox: '0 0 24 24',
    body: '<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2 19h20"/>'
  },
  globe: {
    viewBox: '0 0 24 24',
    body: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'
  },
  ai: {
    viewBox: '0 0 24 24',
    body: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>'
  },
  cal: {
    viewBox: '0 0 24 24',
    body: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'
  },
  check: { viewBox: '0 0 24 24', body: '<path d="M5 12l5 5 9-10"/>' },
  check2: { viewBox: '0 0 24 24', body: '<path d="M2 12l4 4 7-8M10 16l9-10"/>' },
  x: { viewBox: '0 0 24 24', body: '<path d="M6 6l12 12M18 6L6 18"/>' },
  more: {
    viewBox: '0 0 24 24',
    body: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>'
  },
  morev: {
    viewBox: '0 0 24 24',
    body: '<circle cx="12" cy="5" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="19" r="1.6" fill="currentColor"/>'
  },
  reply: { viewBox: '0 0 24 24', body: '<path d="M9 7L4 12l5 5M4 12h9a6 6 0 0 1 6 6v1"/>' },
  pin: { viewBox: '0 0 24 24', body: '<path d="M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v6"/>' },
  smile: {
    viewBox: '0 0 24 24',
    body: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>'
  },
  clip: {
    viewBox: '0 0 24 24',
    body: '<path d="M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 6"/>'
  },
  send: { viewBox: '0 0 24 24', body: '<path d="M5 12h14M13 6l6 6-6 6"/>' },
  flag: { viewBox: '0 0 24 24', body: '<path d="M5 21V4h11l-2 4 2 4H5"/>' },
  tasks: {
    viewBox: '0 0 24 24',
    body: '<rect x="3" y="4" width="6" height="6" rx="1.5"/><rect x="3" y="14" width="6" height="6" rx="1.5"/><path d="M12 7h9M12 17h9"/>'
  },
  layers: {
    viewBox: '0 0 24 24',
    body: '<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17l9 5 9-5"/>'
  },
  // 'share' is the platform's own share glyph (Icon.tsx picks): iOS's box with the arrow out of
  // it, Android's three joined dots. The old screen-with-an-arrow read as "share screen"
  'share-ios': {
    viewBox: '0 0 24 24',
    body: '<path d="M12 15V3.5M8.5 7L12 3.5 15.5 7"/><path d="M8 10.5H6.5A1.5 1.5 0 0 0 5 12v7.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V12a1.5 1.5 0 0 0-1.5-1.5H16"/>'
  },
  'share-android': {
    viewBox: '0 0 24 24',
    body: '<circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.3 13.3l7.4 4.4M15.7 6.3l-7.4 4.4"/>'
  },
  hand: {
    viewBox: '0 0 24 24',
    body: '<path d="M7 11V6a1.5 1.5 0 0 1 3 0v5V4a1.5 1.5 0 0 1 3 0v7V5.5a1.5 1.5 0 0 1 3 0V12V8a1.5 1.5 0 0 1 3 0v7a6 6 0 0 1-12 0v-2l-2.5-3a1.5 1.5 0 0 1 2.5-1z"/>'
  },
  speaker: {
    viewBox: '0 0 24 24',
    body: '<path d="M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'
  },
  flip: {
    viewBox: '0 0 24 24',
    body: '<path d="M4 9a8 8 0 0 1 14-3l2 2M20 15a8 8 0 0 1-14 3l-2-2M18 3v3h-3M6 21v-3h3"/>'
  },
  lock: {
    viewBox: '0 0 24 24',
    body: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
  },
  'eye-off': {
    viewBox: '0 0 24 24',
    body: '<path d="M3 3l18 18M10 10a3 3 0 0 0 4 4M9 5.5A10 10 0 0 1 12 5c5 0 9 4 10 7-.4 1-1.2 2.3-2.3 3.5M6.5 7A12 12 0 0 0 2 12c1 3 5 7 10 7 1.5 0 3-.4 4.2-1"/>'
  },
  eye: {
    viewBox: '0 0 24 24',
    body: '<path d="M2 12c1-3 5-7 10-7s9 4 10 7c-1 3-5 7-10 7S3 15 2 12z"/><circle cx="12" cy="12" r="3"/>'
  },
  download: { viewBox: '0 0 24 24', body: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>' },
  // the desktop's icons.js expand, shrink and minimize (a shared screen's corner, M9)
  expand: { viewBox: '0 0 24 24', body: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>' },
  shrink: { viewBox: '0 0 24 24', body: '<path d="M20 10h-6V4M4 14h6v6M14 10l6-6M10 14l-6 6"/>' },
  minimize: { viewBox: '0 0 24 24', body: '<path d="M5 19h14"/>' },
  // the desktop's icons.js upload and edit (a room's Files, M8)
  upload: { viewBox: '0 0 24 24', body: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>' },
  pencil: {
    viewBox: '0 0 24 24',
    body: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'
  },
  // 1.0.21: a message's Translate
  languages: {
    viewBox: '0 0 24 24',
    body: '<path d="M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"/>'
  },
  copy: {
    viewBox: '0 0 24 24',
    body: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>'
  },
  folder: {
    viewBox: '0 0 24 24',
    body: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'
  },
  trash: { viewBox: '0 0 24 24', body: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>' },
  logout: { viewBox: '0 0 24 24', body: '<path d="M10 4H5v16h5M14 8l4 4-4 4M8 12h10"/>' },
  rooms: {
    viewBox: '0 0 24 24',
    body: '<path d="M4 5h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM20 9h1a1 1 0 0 1 1 1v8l-3-2h-5"/>'
  },
  clock: { viewBox: '0 0 24 24', body: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>' },
  info: {
    viewBox: '0 0 24 24',
    body: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'
  },
  warn: { viewBox: '0 0 24 24', body: '<path d="M12 3l10 18H2zM12 10v4M12 17h.01"/>' },
  wifi: {
    viewBox: '0 0 24 24',
    body: '<path d="M2 8a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0"/><circle cx="12" cy="19.5" r="1.2" fill="currentColor"/>'
  },
  batt: {
    viewBox: '0 0 28 14',
    body: '<rect x="1" y="1" width="23" height="12" rx="3.5"/><rect x="3" y="3" width="17" height="8" rx="2" fill="currentColor" stroke="none"/><path d="M26 5v4" stroke-width="2"/>'
  },
  cell: {
    viewBox: '0 0 20 14',
    body: '<rect x="0" y="9" width="3" height="5" rx="1" fill="currentColor" stroke="none"/><rect x="5" y="6" width="3" height="8" rx="1" fill="currentColor" stroke="none"/><rect x="10" y="3" width="3" height="11" rx="1" fill="currentColor" stroke="none"/><rect x="15" y="0" width="3" height="14" rx="1" fill="currentColor" stroke="none"/>'
  },
  face: {
    viewBox: '0 0 24 24',
    body: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M9 9.5h.01M15 9.5h.01M12 9v4h-1M9 15a4 4 0 0 0 6 0"/>'
  },
  finger: {
    viewBox: '0 0 24 24',
    body: '<path d="M7 11a5 5 0 0 1 10 0v2M5 8a8 8 0 0 1 14 0M9.5 11a2.5 2.5 0 0 1 5 0v4a5 5 0 0 1-2 4M12 11v5a3 3 0 0 0 3 3M7 14v1a7 7 0 0 0 3 5"/>'
  },
  play: {
    viewBox: '0 0 24 24',
    body: '<path d="M8 5l11 7-11 7z" fill="currentColor" stroke="none"/>'
  },
  pause: {
    viewBox: '0 0 24 24',
    body: '<path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" stroke="none"/>'
  },
  camera: {
    viewBox: '0 0 24 24',
    body: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'
  },
  image: {
    viewBox: '0 0 24 24',
    body: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 5"/><circle cx="16" cy="9" r="1.5"/>'
  },
  doc: { viewBox: '0 0 24 24', body: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>' },
  sticker: {
    viewBox: '0 0 24 24',
    body: '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8l-6 6H6a2 2 0 0 1-2-2zM14 20v-6h6"/>'
  },
  at: {
    viewBox: '0 0 24 24',
    body: '<circle cx="12" cy="12" r="4"/><path d="M16 12v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-4 7.5"/>'
  },
  paint: {
    viewBox: '0 0 24 24',
    body: '<path d="M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2s-1-2 0-3 3 0 4-1 3-2 3-5a9 9 0 0 0-9-7z"/><circle cx="7.5" cy="11" r="1.2" fill="currentColor"/><circle cx="11" cy="7.5" r="1.2" fill="currentColor"/><circle cx="16" cy="8" r="1.2" fill="currentColor"/>'
  },
  help: {
    viewBox: '0 0 24 24',
    body: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01"/>'
  },
  bt: { viewBox: '0 0 24 24', body: '<path d="M7 7l10 10-5 5V2l5 5L7 17"/>' },
  ear: {
    viewBox: '0 0 24 24',
    body: '<path d="M6 10a6 6 0 0 1 12 0c0 3-2 4-3 6s-1 5-4 5"/><path d="M9.5 10a2.5 2.5 0 0 1 5 0c0 1.5-1 2-1.5 3"/>'
  },
  moon: { viewBox: '0 0 24 24', body: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>' },
  sun: {
    viewBox: '0 0 24 24',
    body: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/>'
  },
  'arrow-flow': {
    viewBox: '0 0 44 24',
    body: '<path d="M2 12h36M30 5l8 7-8 7" stroke-width="2"/>'
  },
  // 1.0.12's device flow and lock
  smartphone: {
    viewBox: '0 0 24 24',
    body: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 17.5h2"/>'
  },
  monitor: {
    viewBox: '0 0 24 24',
    body: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>'
  },
  devices: {
    viewBox: '0 0 24 24',
    body: '<rect x="2" y="5" width="13" height="10" rx="1.5"/><rect x="17" y="8" width="5" height="11" rx="1.5"/><path d="M6 19h6"/>'
  },
  alert: {
    viewBox: '0 0 24 24',
    body: '<path d="M12 8v5M12 16.5h.01"/><path d="M10.3 3.9L2.6 17.4A2 2 0 0 0 4.3 20.4h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>'
  },
  paste: {
    viewBox: '0 0 24 24',
    body: '<rect x="6" y="5" width="12" height="16" rx="2"/><path d="M9 5a3 3 0 0 1 6 0"/>'
  },
  backspace: {
    viewBox: '0 0 24 24',
    body: '<path d="M8 6h13v12H8l-5-6z"/><path d="M12 10l4 4M16 10l-4 4"/>'
  },
  // 0.0.4: the call's panel button says the tab it opens (Panel.tsx iconOfTab)
  list: {
    viewBox: '0 0 24 24',
    body: '<path d="M5 7h.01M9 7h11M5 12h.01M9 12h11M5 17h.01M9 17h11"/>'
  },
  // a microphone beside lines: what was said, written down (three lines alone read as a menu)
  transcript: {
    viewBox: '0 0 24 24',
    body: '<rect x="5.3" y="3" width="3.4" height="8" rx="1.7" fill="currentColor" stroke="none"/><path d="M2.6 10.5a4.4 4.4 0 0 0 8.8 0M7 15v3.5"/><path d="M15 6.5h6.5M15 12h6.5M15 17.5h4"/>'
  },
  message: {
    viewBox: '0 0 24 24',
    body: '<path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>'
  },
  chart: { viewBox: '0 0 24 24', body: '<path d="M5 20v-8M12 20V5M19 20v-5"/>' },
  captions: {
    viewBox: '0 0 24 24',
    body: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 12h4M13 12h4M7 15.5h7"/>'
  },
  // 1.0.20 (background-effects.md §10.7): a person's head and shoulders in front of a 3×2 field of
  // dots (the middle one of the lower row behind the head), 2 wide, symmetric so Arabic needs nothing
  backdrop: {
    viewBox: '0 0 24 24',
    body: '<g stroke-width="2"><circle cx="12" cy="11" r="3"/><path d="M6.5 22a5.5 5.5 0 0 1 11 0"/><path d="M4 3.5h.01M12 3.5h.01M20 3.5h.01M4 11h.01M20 11h.01"/></g>'
  }
}

export type IconName = keyof typeof ICONS
