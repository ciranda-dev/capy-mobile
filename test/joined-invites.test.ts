import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
mock.module(src('worker/bus'), { exports: { send() {}, on() {} } })
mock.module(src('ui/Avatar').replace(/\.ts$/, '.tsx'), { exports: { lookOf: () => 0 } })
mock.module(src('store/me'), { exports: { getMe: () => null, tagOf: () => '' } })
mock.module(src('store/roomPrefs'), {
  exports: { forgetPrefs() {}, lastReadOf() {}, setLastRead() {} }
})

const { joinedBy, joinedRoom, forgetRoom, resetRooms } = await import('../src/store/rooms.ts')

test('a log out forgets every joined invite', () => {
  joinedBy.set('invite-a', 'room-a')
  joinedBy.set('invite-b', 'room-b')
  resetRooms()
  assert.equal(joinedRoom('invite-a'), undefined)
  assert.equal(joinedRoom('invite-b'), undefined)
})

test('a forgotten room forgets the invites that led to it', () => {
  joinedBy.set('invite-a', 'room-a')
  joinedBy.set('invite-b', 'room-b')
  forgetRoom('room-a')
  assert.equal(joinedRoom('invite-a'), undefined)
  assert.equal(joinedRoom('invite-b'), 'room-b')
})
