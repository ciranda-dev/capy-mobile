import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

;(globalThis as any).__DEV__ = false
const posted: any[] = []
const played: string[] = []
const forgot: string[] = []
const handlers: Record<string, (h: any, payload?: any) => void> = {}
const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
mock.module('react-native', {
  exports: { AppState: { currentState: 'active' }, Platform: { OS: 'ios' } }
})
mock.module(src('worker/bus'), { exports: { send() {} } })
mock.module(src('media/worklet'), {
  exports: {
    post: (message: any) => posted.push(message),
    on: (type: string, fn: any) => {
      handlers[type] = fn
      return () => {}
    }
  }
})
mock.module(src('media/native'), {
  exports: {
    native: {
      playPcm: (key: string) => played.push(key),
      forgetPeer: (key: string) => forgot.push(key),
      clearFrames() {}
    }
  }
})

const { createCallRemote } = await import('../src/media/call-remote.ts')

test('a shared screen’s sound plays under its own key, apart from the voice and its level', () => {
  const A = 'aa'.repeat(32)
  const levels: [string, number][] = []
  const counts: any = { opusIn: 0 }
  const remote = createCallRemote(
    'room',
    () => counts,
    (key, level) => levels.push([key, level]),
    () => false
  )
  remote.listen()
  remote.audio({ type: 'audio', from: A, seq: 7, data: 'dm9pY2U=' })
  remote.screenAudio({ type: 'screen-audio', from: A, seq: 1, data: 'c29uZw==' })
  assert.deepEqual(
    posted.map((m) => [m.type, m.key, m.data]),
    [
      ['opus-in', A, 'dm9pY2U='],
      ['opus-in', A + ':screen', 'c29uZw==']
    ]
  )
  handlers.pcm({ key: A + ':screen', level: 0.8 }, new Uint8Array(4))
  handlers.pcm({ key: A, level: 0.5 }, new Uint8Array(4))
  assert.deepEqual(played, [A + ':screen', A])
  assert.deepEqual(levels, [[A, 0.5]])

  remote.keep([{ key: A, screen: false }], [])
  assert.deepEqual(forgot, [A + ':screen'], 'the sound goes with the share, the voice stays')
  remote.keep([], [])
  assert.deepEqual(forgot, [A + ':screen', A])
  assert.deepEqual(
    levels,
    [
      [A, 0.5],
      [A, 0]
    ],
    'the screen’s sound never sets a level'
  )
  remote.stop()
})
