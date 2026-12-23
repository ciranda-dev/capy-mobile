import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
mock.module(src('worker/bus'), { exports: { on: () => () => {}, send() {} } })
mock.module(src('store/settings'), { exports: { get: () => undefined, set() {} } })
mock.module(src('store/me'), { exports: { getMe: () => null } })
mock.module(src('store/rooms'), { exports: { getRoom: () => null } })
mock.module(src('i18n'), { exports: { t: (text: string) => text } })
mock.module(src('ai/jobs'), { exports: { detect: () => null } })

const { entriesOf } = await import('../src/ai/found.ts')

test('what Ask finds of a named voice is said by that voice', () => {
  const entries = entriesOf(
    [
      { key: 'dan', startMs: 2, text: 'Hi.', name: 'Ana' },
      { key: 'dan', startMs: 1, text: 'Hello.', name: null }
    ],
    (key) => (key === 'dan' ? 'Daniel' : key)
  )
  assert.deepEqual(
    entries.map((entry) => entry.name),
    ['Daniel', 'Ana']
  )
})
