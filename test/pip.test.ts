import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const calls: any[] = []
let onPip: (payload: { on: boolean }) => void = () => {}
const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
mock.module('react-native', { exports: { Platform: { OS: 'ios' } } })
mock.module(src('media/native'), {
  exports: {
    native: {
      setPip: (...args: any[]) => calls.push(args),
      addListener: (event: string, fn: any) => {
        if (event === 'onPip') onPip = fn
        return { remove() {} }
      }
    }
  }
})

const { setPip, pipShown } = await import('../src/media/pip.ts')
const { wantOf } = await import('../src/media/wants.ts')

test('the small window asks for its stream only while it is up, at its shape', () => {
  setPip({ stream: 'ana|camera', name: 'Ana', wide: false, recording: '' })
  assert.deepEqual(calls.at(-1), [true, 'ana|camera', 'Ana', false, ''])
  assert.equal(wantOf('ana|camera'), null, 'in front the call screen asks for itself')
  onPip({ on: true })
  assert.equal(pipShown(), true)
  assert.deepEqual(wantOf('ana|camera'), { width: 360, height: 640 })
  setPip({ stream: 'ana|camera', name: 'Ana', wide: true, recording: '' })
  assert.deepEqual(wantOf('ana|camera'), { width: 640, height: 360 }, 'a turned picture')
  setPip({ stream: 'bo|camera', name: 'Bo', wide: false, recording: '' })
  assert.equal(wantOf('ana|camera'), null, 'the one before is let go')
  assert.deepEqual(wantOf('bo|camera'), { width: 360, height: 640 })
  onPip({ on: false })
  assert.equal(pipShown(), false)
  assert.equal(wantOf('bo|camera'), null)
})

test('no call: the native side hears off and nothing is asked for', () => {
  onPip({ on: true })
  setPip(null)
  assert.deepEqual(calls.at(-1), [false, null, '', false, ''])
  assert.equal(wantOf('bo|camera'), null)
  onPip({ on: false })
})

test('a call being recorded says so in the small window too', () => {
  setPip({ stream: null, name: 'Ana', wide: false, recording: 'Recording' })
  assert.deepEqual(calls.at(-1), [true, null, 'Ana', false, 'Recording'])
  setPip(null)
})
