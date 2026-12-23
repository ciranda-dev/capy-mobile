import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const fill = (text: string, vars?: Record<string, unknown>) =>
  text.replace(/\{(\w+)\}/g, (all, name) => (vars && name in vars ? String(vars[name]) : all))
mock.module(src('i18n'), { exports: { t: fill, lang: 'en', capital: (s: string) => s } })
mock.module(src('worker/bus'), { exports: { send() {}, on() {} } })
mock.module(src('ui/Avatar').replace(/\.ts$/, '.tsx'), { exports: { lookOf: () => 0 } })
mock.module(src('store/me'), { exports: { getMe: () => null, tagOf: () => '' } })
mock.module(src('store/roomPrefs'), {
  exports: { forgetPrefs() {}, lastReadOf() {}, setLastRead() {} }
})
mock.module(src('store/settings'), { exports: { get: () => undefined, subscribe() {} } })
mock.module(src('lib/polls'), { exports: { pollOf: () => null } })
mock.module(src('screens/chat/parts/bubbleLook'), { exports: { lookOf: () => '' } })

const { rowsOf } = await import('../src/screens/chat/parts/rows.ts')
const { previewOf } = await import('../src/store/roomList.ts')

const MINUTE = 60 * 1000
const AT = new Date(2026, 11, 20, 14, 0).getTime()
let n = 0
const line = (fields: Record<string, unknown>) => ({
  id: String(AT + n).padStart(15, '0') + '-' + String(n++).padStart(8, '0'),
  text: '',
  verified: true,
  ...fields
})
const roomOf = (history: any[]) =>
  ({
    id: 'r',
    name: 'Team',
    history,
    members: new Map(),
    typing: [],
    blocked: new Set(),
    calls: []
  }) as any
const people = (history: any[]) =>
  rowsOf(roomOf(history), { texts: [], files: [] }).filter((row) => row.kind === 'people')

test('joins close together are one line, a message or a gap starts another', () => {
  const rows = people([
    line({ from: 'a', at: AT, joined: true }),
    line({ from: 'b', at: AT + 10 * MINUTE, joined: true }),
    line({ from: 'c', at: AT + 12 * MINUTE, joined: true }),
    line({ from: 'd', at: AT + 22 * MINUTE + 1, joined: true }),
    line({ from: 'e', at: AT + 31 * MINUTE, text: 'hi' }),
    line({ from: 'f', at: AT + 32 * MINUTE, joined: true })
  ])
  assert.deepEqual(
    rows.map((row: any) => row.people.map((message: any) => message.from)),
    [['a', 'b', 'c'], ['d'], ['f']]
  )
  assert.match((rows[0] as any).words, /^\{names\} joined · /)
  assert.match((rows[1] as any).words, /^\{name\} joined · /)
})

test('your own join is not a line, someone who left or was removed is', () => {
  const rows = people([
    line({ from: 'me', at: AT, joined: true, mine: true }),
    line({ from: 'a', at: AT + MINUTE, left: true }),
    line({ from: 'b', at: AT + 2 * MINUTE, removed: true })
  ])
  assert.deepEqual(
    rows.map((row: any) => [row.people[0].from, row.words.split(' · ')[0]]),
    [
      ['a', '{name} left'],
      ['b', '{name} was removed']
    ]
  )
})

test('the room list says a join, a leave or a removal as the line does, never your own join', () => {
  const said = (message: Record<string, unknown>) => {
    const room = roomOf([line({ at: AT, ...message })])
    room.members.set('a', { key: 'a', name: 'Ana' })
    return previewOf({ ...room, call: [] }).text
  }
  assert.equal(said({ from: 'a', joined: true }), 'Ana joined the room')
  assert.equal(said({ from: 'a', left: true }), 'Ana left the room')
  assert.equal(said({ from: 'a', removed: true }), 'Ana was removed from the room')
  assert.equal(said({ from: 'me', joined: true, mine: true }), 'No messages yet')
})
