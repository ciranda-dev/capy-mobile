// The call's door to the phone's media (src/media/, the media area's; its README.md is the API):
// the lobby's preview, the call's microphone, camera, sound route and players, the two views and
// the call's sounds. Media sends the room's 'audio', 'video', 'keyframe', 'camera' and 'speaking'
// itself; the call sends join-call first and leave-call before stop(), as desktop call.js does.
// While the build has no media (available() false) nothing opens, which is what the screens say.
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
  // 0.0.4 item 6: your screen in the call (src/media/screen.ts)
  screenSupport: () => api.screenSupport(),
  startScreen: api.startScreen,
  stopScreen: api.stopScreen,
  onScreen: api.onScreen
}
