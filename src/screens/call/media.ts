import * as api from '../../media'

export type { Call, CameraState, Facing, Preview, Route, Track } from '../../media'

export const media = {
  available: () => api.available(),
  permissions: () => api.permissions(),
  requestMic: () => api.requestMic(),
  requestCamera: () => api.requestCamera(),
  openPreview: api.openPreview,
  startCall: api.startCall,
  VideoView: api.VideoView,
  SelfView: api.SelfView,
  tones: api.tones,
  setNoiseSuppression: api.setNoiseSuppression,
  screenSupport: () => api.screenSupport(),
  startScreen: api.startScreen,
  stopScreen: api.stopScreen,
  onScreen: api.onScreen,
  setPip: api.setPip,
  usePip: api.usePip,
  multitaskingCamera: api.multitaskingCamera,
  reportCall: api.reportCall,
  reportMuted: api.reportMuted,
  reportEnded: api.reportEnded,
  followCallKit: api.followCallKit,
  systemRings: api.systemRings,
  endSystemRing: api.endSystemRing,
  takeSystemMute: api.takeSystemMute
}
