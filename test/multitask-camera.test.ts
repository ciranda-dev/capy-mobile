import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const sent: any[] = []
let appState: (next: string) => void = () => {}
let interrupted: (reason: string | null) => void = () => {}
const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
mock.module('react-native', {
  exports: {
    AppState: {
      currentState: 'active',
      addEventListener: (_: string, fn: any) => {
        appState = fn
        return { remove() {} }
      }
    },
    Platform: { OS: 'ios' }
  }
})
mock.module(src('worker/bus'), { exports: { send: (message: any) => sent.push(message) } })
mock.module(src('media/worklet'), {
  exports: { request: () => Promise.resolve({}), post() {}, on: () => () => {} }
})
mock.module(src('media/native'), {
  exports: {
    holdCamera: () => Promise.resolve(() => {}),
    facingNow: () => 'front',
    setCameraRate() {},
    restartCamera: () => Promise.resolve(),
    cameraStats: () => null,
    multitaskingCamera: () => true,
    onCameraInterrupted: (fn: any) => {
      interrupted = fn
      return () => {}
    }
  }
})
mock.module(src('media/background'), { exports: { frameAllowed: () => true } })

const { createCallCamera } = await import('../src/media/call-camera.ts')

const said = () =>
  sent
    .splice(0)
    .filter((m) => m.type === 'camera')
    .map((m) => m.on)

test('with multitasking camera access the others see the camera off only while iOS really stops it', async () => {
  const cam = createCallCamera(
    'room',
    () => ({}) as any,
    () => false
  )
  const off = cam.listen()
  await cam.set(true, () => {})
  assert.deepEqual(said(), [true])
  appState('background')
  assert.deepEqual(said(), [], 'going to picture in picture keeps it on')
  interrupted('background')
  assert.deepEqual(said(), [false], 'no small window: iOS stops it, the others are told')
  interrupted(null)
  assert.deepEqual(said(), [true], 'the small window is back')
  interrupted('background')
  appState('active')
  assert.deepEqual(said(), [false, true])
  interrupted('camera-in-use')
  assert.deepEqual(said(), [], 'another reason is not the background')
  off()
})
