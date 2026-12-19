// The call's stage keeps its dark ground in both themes (mobile.css .call, .tile, .cb, .callhead):
// a call is pictures and faces on black, as the desktop's stage is. What sits on it (the chips,
// the green border, the signal, sheets and cards) takes the theme's tokens.
export const stage = {
  bg: '#07060d',
  tile: '#14121f',
  tileBorder: '#221f33',
  text: '#f2eef8',
  sub: '#a79fb6',
  button: '#1c1a2b',
  buttonPressed: '#332f4a', // the controls' btnStageBgActive
  offPressed: '#3a1a22',
  buttonText: '#f2eef8',
  off: '#2a1519',
  offText: '#ff8f8f',
  leave: '#e5484d',
  buttonOff: '#15131f', // a control that can't be used now: recoloured, never faded
  buttonTextOff: '#6f6987',
  caret: '#2a2640',
  nameBg: 'rgba(0,0,0,0.5)',
  captionBg: 'rgba(0,0,0,0.6)',
  ring: 'rgba(95,212,160,0.3)',
  // the incoming call's pulse around the room's face (the desktop's .ring__face, var(--success))
  pulse: '#5fd4a0',
  // mobile.css .tile.video and .preview.cam: a camera tile before its first picture
  videoA: '#1d3a2a',
  previewA: '#2a3d4a',
  previewB: '#15202a',
  share: '#0d1a2a',
  // 0.0.4: your camera on and not sending (the theme's dark `warning`, ≈11:1 on `tile`)
  warn: '#f2c47a'
}
