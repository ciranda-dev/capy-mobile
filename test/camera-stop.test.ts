import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const sent: any[] = []
const posted: any[] = []
let held: (release: () => void) => void = () => {}
const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
mock.module('react-native', {
  exports: { AppState: { currentState: 'active' }, Platform: { OS: 'ios' } }
})
mock.module(src('worker/bus'), { exports: { send: (message: any) => sent.push(message) } })
mock.module(src('media/worklet'), {
  exports: {
    request: () => Promise.resolve({}),
    post: (message: any) => posted.push(message),
    on: () => () => {}
  }
})
mock.module(src('media/native'), {
  exports: {
    holdCamera: () => new Promise((resolve) => (held = resolve)),
    facingNow: () => 'front',
    setCameraRate() {},
    restartCamera: () => Promise.resolve(),
    cameraStats: () => null,
    multitaskingCamera: () => false,
    onCameraInterrupted: () => () => {}
  }
})
mock.module(src('media/background'), { exports: { frameAllowed: () => true } })

const { createCallCamera } = await import('../src/media/call-camera.ts')

test('a call that ends while the camera opens lets the camera go', async () => {
  let ended = false
  let changed = 0
  const cam = createCallCamera(
    'room',
    () => ({}) as any,
    () => ended
  )
  const turning = cam.set(true, () => changed++)
  await new Promise((resolve) => setImmediate(resolve))
  ended = true
  cam.stop()
  cam.release()
  let released = false
  held(() => (released = true))
  assert.equal(await turning, false)
  assert.equal(released, true)
  assert.equal(cam.on(), false)
  assert.equal(changed, 0)
  assert.deepEqual(
    sent.filter((message) => message.type === 'camera'),
    []
  )
  assert.deepEqual(
    posted.map((message) => message.type),
    ['cam-close']
  )
})
