import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const listeners: ((message: any) => void)[] = []
mock.module(src('worker/bus'), {
  exports: {
    send() {},
    on: (fn: (message: any) => void) => {
      listeners.push(fn)
      return () => {}
    }
  }
})
mock.module(src('ui/Avatar').replace(/\.ts$/, '.tsx'), { exports: { lookOf: () => 0 } })
mock.module(src('store/me'), { exports: { getMe: () => null, tagOf: () => '' } })
mock.module(src('store/settings'), { exports: { subscribe() {} } })
mock.module(src('i18n'), { exports: { t: (text: string) => text } })
mock.module(src('store/roomPrefs'), {
  exports: {
    followAccount() {},
    migrateRoomPrefs() {},
    forgetPrefs() {},
    lastReadOf() {},
    setLastRead() {}
  }
})

const { init } = await import('../src/store/roomsWire.ts')
const { getRoom, roomTitle } = await import('../src/store/rooms.ts')
init()
const heard = (message: any) => {
  for (const fn of listeners) fn(message)
}
const key = 'ab'.repeat(32)

test('a direct room shows the other person, and only while it is direct', () => {
  heard({
    type: 'rooms',
    rooms: [{ id: 'r', name: 'Me, Bia', direct: { key, name: 'Bia', waiting: true } }]
  })
  const room = getRoom('r')!
  assert.deepEqual(room.direct, { key, name: 'Bia', waiting: true }, 'until Bia replies')
  assert.equal(room.name, 'Me, Bia', 'the room keeps its own name')
  assert.equal(roomTitle(room), 'Bia')
  heard({ type: 'rooms', rooms: [{ id: 'r', name: 'Project X' }] })
  assert.equal(room.direct, null)
  assert.equal(roomTitle(room), 'Project X')
})

test('a direct room with no name of its person keeps the room name, and waiting must be true', () => {
  heard({
    type: 'rooms',
    rooms: [{ id: 'q', name: 'Me, Caio', direct: { key, name: '', waiting: 'yes' } }]
  })
  const room = getRoom('q')!
  assert.equal(roomTitle(room), 'Me, Caio')
  assert.equal(room.direct?.waiting, false)
})

test('a direct entry without a key is no direct room', () => {
  heard({ type: 'rooms', rooms: [{ id: 's', name: 'Team', direct: { name: 'Bia' } }] })
  assert.equal(getRoom('s')!.direct, null)
})
