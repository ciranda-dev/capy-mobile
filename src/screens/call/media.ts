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
  screenSupport: () => api.screenSupport(),
  startScreen: api.startScreen,
  stopScreen: api.stopScreen,
  onScreen: api.onScreen
}
