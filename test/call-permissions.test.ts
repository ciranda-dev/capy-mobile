import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const MIC = 'Capy can’t use the microphone. Allow it in Settings.'
const CAMERA = 'Capy can’t use the camera. Allow it in Settings.'
const steps: string[] = []
const toasts: string[] = []
const platform = { OS: 'android' }
const allow = { mic: true, camera: true, preview: true, take: true }
const started: any[] = []
const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href

const problem: { emit: (what: string) => void } = { emit: () => {} }

function fakeCall(muted: boolean) {
  const state = { muted, camera: false }
  const noop = () => () => {}
  return {
    state,
    muted: () => state.muted,
    setMuted: (value: boolean) => (state.muted = value),
    camera: () => state.camera,
    setCamera: (value: boolean) => {
      steps.push('camera on ' + value)
      return Promise.resolve((state.camera = value))
    },
    cameraNow: () => null,
    facing: () => 'front',
    pickedRoute: () => 'speaker',
    routes: () => ['speaker'],
    handset: () => false,
    setKeepAlive() {},
    takeMic: () => {
      steps.push('take mic')
      return allow.take
    },
    stop() {},
    onRoute: noop,
    onHandset: noop,
    onLevel: noop,
    onTalking: noop,
    onVideo: noop,
    onCameraState: noop,
    onProblem: (fn: any) => {
      problem.emit = fn
      return () => {}
    }
  }
}
let call = fakeCall(true)

mock.module('react-native', { exports: { Platform: platform } })
mock.module(src('store/settings'), { exports: { subscribe: () => () => {} } })
mock.module(src('store/rooms'), { exports: { getRoom: () => ({ name: 'Room' }) } })
mock.module(src('store/sharing'), { exports: { setSharing() {} } })
mock.module(src('worker/bus'), { exports: { send() {} } })
mock.module(src('screens/settings/prefs'), { exports: { get: () => undefined } })
mock.module(src('i18n'), { exports: { t: (text: string) => text } })
mock.module(src('lib/perf'), { exports: { mark() {} } })
mock.module(src('screens/call/media'), {
  exports: {
    media: {
      available: () => true,
      requestMic: () => {
        steps.push('ask mic')
        return Promise.resolve(allow.mic)
      },
      requestCamera: () => {
        steps.push('ask camera')
        return Promise.resolve(allow.camera)
      },
      openPreview: (opts: any) => {
        steps.push('preview camera ' + opts.camera)
        return allow.preview ? Promise.resolve({ opts }) : Promise.reject(new Error('no preview'))
      },
      startCall: (roomId: string, opts: any) => {
        started.push(opts)
        call = fakeCall(opts.muted)
        return Promise.resolve(call)
      },
      onScreen() {},
      stopScreen() {},
      setNoiseSuppression() {},
      screenSupport: () => 'yes',
      multitaskingCamera: () => false,
      reportMuted() {}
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

function reset(os = 'android', mic = true, camera = true) {
  platform.OS = os
  allow.mic = mic
  allow.camera = camera
  allow.preview = true
  allow.take = true
  steps.length = 0
  toasts.length = 0
  started.length = 0
}

const settle = () => new Promise((resolve) => setImmediate(resolve))

async function start(options: { muted?: boolean; micBlocked?: boolean } = {}) {
  await new Promise((resolve) =>
    media.startMedia(
      'room',
      { muted: false, camera: false, facing: 'front', preview: null, ...options },
      resolve
    )
  )
}

test('on Android the lobby asks for the microphone, then the camera, before it opens them', async () => {
  reset()
  const opened = await media.openLobbyPreview(true, 'front')
  assert.deepEqual(steps, ['ask mic', 'ask camera', 'preview camera true'])
  assert.equal(opened.mic, true)
  assert.equal(opened.camera, true)
  assert.ok(opened.preview)
})

test('with the camera off the lobby asks only for the microphone', async () => {
  reset()
  await media.openLobbyPreview(false, 'front')
  assert.deepEqual(steps, ['ask mic', 'preview camera false'])
})

test('a no keeps what was refused closed, and the lobby still opens for the rest', async () => {
  reset('android', false, false)
  const opened = await media.openLobbyPreview(true, 'front')
  assert.deepEqual(steps, ['ask mic', 'ask camera', 'preview camera false'])
  assert.equal(opened.mic, false)
  assert.equal(opened.camera, false)
})

test('a question that fails counts as a no', async () => {
  reset()
  const warn = console.warn
  console.warn = () => {}
  const { media: api } = (await import(src('screens/call/media'))) as any
  const ask = api.requestMic
  api.requestMic = () => Promise.reject(new Error('no activity'))
  try {
    const opened = await media.openLobbyPreview(false, 'front')
    assert.equal(opened.mic, false)
  } finally {
    api.requestMic = ask
    console.warn = warn
  }
})

test('iOS asks nothing first: it asks as it opens the microphone and the camera', async () => {
  reset('ios', false, false)
  const opened = await media.openLobbyPreview(true, 'front')
  assert.deepEqual(steps, ['preview camera true'])
  assert.equal(opened.mic, true)
  assert.equal(opened.camera, true)
  assert.equal(await media.allowCamera(), true)
  assert.deepEqual(steps, ['preview camera true'])
})

test('a call joined with the microphone refused starts muted and says to allow it in Settings', async () => {
  reset('android', false)
  await start({ muted: false, micBlocked: true })
  assert.equal(started[0].muted, true)
  assert.equal(media.mediaState.muted, true)
  assert.deepEqual(toasts, [MIC])
  problem.emit('mic-gone')
  assert.deepEqual(toasts, [MIC], 'not "your microphone went away"')
  media.toggleMute()
  await settle()
  assert.equal(call.state.muted, true, 'unmuting can’t send a voice it doesn’t have')
  media.holdToTalk(true)
  await settle()
  assert.equal(call.state.muted, true)
  assert.deepEqual(toasts, [MIC, MIC, MIC])
  assert.deepEqual(steps, ['ask mic', 'ask mic'])
  media.stopMedia()
  reset()
  await start({ muted: false })
  assert.equal(started[0].muted, false, 'the next call is not held to it')
  assert.deepEqual(toasts, [])
  problem.emit('mic-gone')
  assert.deepEqual(toasts, ['Your microphone went away. Plug it back in, or pick another one.'])
  media.stopMedia()
})

test('allowed in the call after a no, the microphone is taken and unmutes', async () => {
  reset('android', false)
  await start({ micBlocked: true })
  allow.mic = true
  media.toggleMute()
  await settle()
  assert.deepEqual(steps, ['ask mic', 'take mic'])
  assert.equal(call.state.muted, false)
  media.toggleMute()
  assert.equal(call.state.muted, true, 'and mutes again as any call does')
  media.toggleMute()
  assert.equal(call.state.muted, false)
  assert.deepEqual(steps, ['ask mic', 'take mic'], 'asked once')
  media.stopMedia()
})

test('a microphone that fails to start once allowed stays blocked and says so', async () => {
  reset('android', false)
  await start({ micBlocked: true })
  allow.mic = true
  allow.take = false
  toasts.length = 0
  media.toggleMute()
  await settle()
  assert.equal(call.state.muted, true)
  assert.deepEqual(toasts, ["Couldn't open the microphone."])
  allow.take = true
  media.toggleMute()
  await settle()
  assert.deepEqual(
    steps,
    ['ask mic', 'take mic', 'ask mic', 'take mic'],
    'the next tap tries again'
  )
  assert.equal(call.state.muted, false)
  media.stopMedia()
})

test('a call that ends while Android asks for the microphone is left alone', async () => {
  reset('android', false)
  await start({ micBlocked: true })
  const ended = call
  allow.mic = true
  toasts.length = 0
  media.toggleMute()
  media.stopMedia()
  await settle()
  assert.deepEqual(steps, ['ask mic'])
  assert.equal(ended.state.muted, true)
  assert.deepEqual(toasts, [])
})

test('a preview that fails to open keeps what was refused', async () => {
  reset('android', false, false)
  allow.preview = false
  const warn = console.warn
  console.warn = () => {}
  try {
    const opened = await media.openLobbyPreview(true, 'front')
    assert.equal(opened.preview, null)
    assert.equal(opened.mic, false)
    assert.equal(opened.camera, false)
  } finally {
    console.warn = warn
  }
})

test('a call that ends while Android asks for the camera is left alone', async () => {
  reset()
  await start()
  const turning = media.toggleCamera()
  media.stopMedia()
  await turning
  assert.equal(call.state.camera, false)
  assert.deepEqual(steps, ['ask camera'])
})

test('in a call on Android the camera asks before it opens, and stays off on a no', async () => {
  reset('android', true, false)
  await start()
  await media.toggleCamera()
  assert.deepEqual(steps, ['ask camera'])
  assert.equal(call.state.camera, false)
  assert.deepEqual(toasts, [CAMERA])
  allow.camera = true
  steps.length = 0
  await media.toggleCamera()
  assert.deepEqual(steps, ['ask camera', 'camera on true'])
  assert.equal(call.state.camera, true)
  steps.length = 0
  await media.toggleCamera()
  assert.deepEqual(steps, ['camera on false'], 'turning it off asks nothing')
  media.stopMedia()
})

test('in a call on iOS the camera opens as before, with no question first', async () => {
  reset('ios', false, false)
  await start()
  await media.toggleCamera()
  assert.deepEqual(steps, ['camera on true'])
  media.stopMedia()
})
