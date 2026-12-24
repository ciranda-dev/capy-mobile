import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const sent: any[] = []
const toasts: string[] = []
const prefs: Record<string, any> = {}
const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href

const heard: { talking: (talking: boolean, muted: boolean) => void } = { talking: () => {} }
const video: {
  got: (key: string, track: string, size: { width: number; height: number } | null) => void
} = { got: () => {} }

function fakeCall() {
  const state = { muted: true, camera: false }
  const noop = () => () => {}
  return {
    state,
    muted: () => state.muted,
    setMuted: (value: boolean) => (state.muted = value),
    camera: () => state.camera,
    setCamera: async (value: boolean) => (state.camera = value),
    cameraNow: () => null,
    facing: () => 'front',
    pickedRoute: () => 'speaker',
    routes: () => ['speaker'],
    handset: () => false,
    setKeepAlive() {},
    stop() {},
    onRoute: noop,
    onHandset: noop,
    onLevel: noop,
    onTalking: (fn: any) => {
      heard.talking = fn
      return () => {}
    },
    onVideo: (fn: any) => {
      video.got = fn
      return () => {}
    },
    onCameraState: noop,
    onProblem: noop
  }
}
let call = fakeCall()
let multitasking = false
const reported: boolean[] = []

mock.module('react-native', { exports: { Platform: { OS: 'ios' } } })
mock.module(src('store/settings'), { exports: { subscribe: () => () => {} } })
mock.module(src('store/rooms'), { exports: { getRoom: () => ({ name: 'Room' }) } })
mock.module(src('store/sharing'), { exports: { setSharing() {} } })
mock.module(src('worker/bus'), { exports: { send: (message: any) => sent.push(message) } })
mock.module(src('screens/settings/prefs'), {
  exports: {
    get: (key: string) => prefs[key],
    set: (key: string, value: any) => (prefs[key] = value)
  }
})
mock.module(src('i18n'), { exports: { t: (text: string) => text } })
mock.module(src('lib/perf'), { exports: { mark() {} } })
mock.module(src('screens/call/media'), {
  exports: {
    media: {
      available: () => true,
      startCall: () => Promise.resolve(call),
      onScreen() {},
      stopScreen() {},
      setNoiseSuppression() {},
      screenSupport: () => 'yes',
      multitaskingCamera: () => multitasking,
      reportMuted: (muted: boolean) => reported.push(muted)
    }
  }
})
mock.module(src('media/background'), {
  exports: { getStatus: () => ({ state: 'off' }), setPick() {} }
})
mock.module(src('screens/call/state/store'), {
  exports: { createSignal: () => ({ changed() {}, use() {} }) }
})
mock.module(src('screens/call/state/sessionSignal'), { exports: { signal: { changed() {} } } })
mock.module(src('screens/call/state/toast'), {
  exports: { toast: (text: string) => toasts.push(text) }
})

const media = await import('../src/screens/call/state/callMedia.ts')

async function start(roomId: string, camera = false, audioOnly = false) {
  call = fakeCall()
  await new Promise((resolve) =>
    media.startMedia(
      roomId,
      { muted: true, camera, facing: 'front', preview: null, audioOnly },
      resolve
    )
  )
}

test('holding the mic talks while muted, and letting go mutes again', async () => {
  await start('room')
  media.holdToTalk(true)
  assert.equal(call.state.muted, false)
  assert.equal(media.mediaState.holding, true)
  media.holdToTalk(false)
  assert.equal(call.state.muted, true)
  assert.equal(media.mediaState.holding, false)

  media.toggleMute()
  media.holdToTalk(true)
  assert.equal(media.mediaState.holding, false, 'unmuted already: holding changes nothing')
  media.holdToTalk(false)
  assert.equal(call.state.muted, false, 'and letting go leaves the mic on')
  media.stopMedia()
})

test('audio only asks for no video, keeps the camera off, and the toggle in the call ends with it', async () => {
  sent.length = 0
  await start('room', true, true)
  assert.deepEqual(sent, [{ type: 'call-view', roomId: 'room', camera: [], screen: [] }])
  assert.equal(call.state.camera, false, 'a call joined audio only starts with no camera')
  toasts.length = 0
  await media.toggleCamera()
  assert.equal(call.state.camera, false)
  assert.equal(toasts.length, 1, 'and says why')

  await media.setAudioOnly(false)
  assert.deepEqual(sent.at(-1), { type: 'call-view', roomId: 'room', camera: null, screen: null })
  await media.toggleCamera()
  assert.equal(call.state.camera, true)

  await media.setAudioOnly(true)
  assert.deepEqual(sent.at(-1), { type: 'call-view', roomId: 'room', camera: [], screen: [] })
  assert.equal(call.state.camera, false, 'turning it on stops the camera')
  media.stopMedia()
  assert.equal(media.mediaState.audioOnly, false, 'the next call starts as its lobby says')
})

test('a camera that finishes opening after audio only went on is turned off', async () => {
  await start('room')
  let opened: (value: boolean) => void = () => {}
  call.setCamera = (value: boolean) =>
    value
      ? new Promise((resolve) => (opened = (on) => resolve((call.state.camera = on))))
      : Promise.resolve((call.state.camera = false))
  const turning = media.toggleCamera()
  await media.setAudioOnly(true)
  opened(true)
  await turning
  assert.equal(call.state.camera, false)
  media.stopMedia()
})

test('muted by the owner while holding: the hold ends and the mic stays muted', async () => {
  await start('room')
  media.holdToTalk(true)
  media.mutedByOwner()
  assert.equal(call.state.muted, true)
  assert.equal(media.mediaState.holding, false)
  assert.equal(media.mediaState.muted, true, 'the button reads muted again')
  media.stopMedia()
})

test('the last word after letting go is not called muted, a later one is', async () => {
  await start('room')
  toasts.length = 0
  media.holdToTalk(true)
  media.holdToTalk(false)
  heard.talking(true, true)
  assert.equal(toasts.length, 0)
  const now = Date.now
  Date.now = () => now() + 5000
  try {
    heard.talking(true, true)
  } finally {
    Date.now = now
  }
  assert.deepEqual(toasts, ["You're muted. Unmute to be heard."])
  media.stopMedia()
})

test('holding the mic before it is ready says so', () => {
  toasts.length = 0
  media.holdToTalk(true)
  assert.deepEqual(toasts, ["Couldn't open the microphone."])
})

test('a person’s camera shape and shared screen size are kept apart', async () => {
  await start('room')
  const of = () => media.mediaState.videos.get('ana')
  video.got('ana', 'camera', { width: 1280, height: 720 })
  assert.deepEqual(of(), { camera: true, screen: null, wide: true })
  video.got('ana', 'screen', { width: 1920, height: 1080 })
  assert.deepEqual(of(), { camera: true, screen: { width: 1920, height: 1080 }, wide: true })
  video.got('ana', 'camera', null)
  assert.deepEqual(of(), { camera: false, screen: { width: 1920, height: 1080 }, wide: false })
  video.got('ana', 'screen', null)
  assert.deepEqual(of(), { camera: false, screen: null, wide: false })
  media.stopMedia()
})

test('on iOS the camera turns off in the background and back on when Capy returns', async () => {
  await start('room')
  await media.toggleCamera()
  assert.equal(call.state.camera, true)
  await media.followApp('background', false)
  assert.equal(call.state.camera, true, 'Android keeps its camera')
  await media.followApp('background', true)
  assert.equal(call.state.camera, false, 'the others see it off, not its last frame')
  assert.equal(media.mediaState.camera, false)
  await media.followApp('active', true)
  assert.equal(call.state.camera, true, 'back on as it was')
  await media.toggleCamera()
  await media.followApp('background', true)
  await media.followApp('active', true)
  assert.equal(call.state.camera, false, 'a camera turned off before stays off')
  media.stopMedia()
})

test('a camera that opens after Capy went away again is paused, and returns with Capy', async () => {
  await start('room')
  await media.followApp('background', true)
  await media.toggleCamera()
  assert.equal(call.state.camera, false, 'opened in the background: paused at once')
  await media.followApp('active', true)
  assert.equal(call.state.camera, true)
  media.stopMedia()
  await media.followApp('active', true)
})

test('with multitasking camera access the camera stays on in the background, for picture in picture', async () => {
  multitasking = true
  await start('room')
  await media.toggleCamera()
  await media.followApp('background', true)
  assert.equal(call.state.camera, true, 'iOS keeps it in the small window')
  await media.followApp('active', true)
  assert.equal(call.state.camera, true)
  media.stopMedia()
  multitasking = false
})

test('the mute the call screen shows is the one CallKit shows, both ways', async () => {
  await start('room')
  reported.length = 0
  media.toggleMute()
  assert.equal(call.state.muted, false)
  assert.equal(reported.at(-1), false, 'unmuted here: the system call is told')
  media.mutedFromCallKit(true)
  assert.equal(call.state.muted, true, 'muted from the lock screen mutes Capy')
  assert.equal(media.mediaState.muted, true)
  media.mutedFromCallKit(true)
  assert.equal(call.state.muted, true, 'the same again changes nothing')
  media.stopMedia()
  media.mutedFromCallKit(false)
  assert.equal(call.state.muted, true, 'no call: nothing to unmute')
})
