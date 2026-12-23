import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
mock.module('react-native', { exports: { Platform: { OS: 'ios' }, Share: {} } })
mock.module('expo-clipboard', { exports: {} })
mock.module('expo-file-system', { exports: { File: class {}, Paths: {} } })
mock.module(src('i18n'), {
  exports: {
    lang: 'en',
    capital: (text: string) => text,
    t: (text: string, vars: Record<string, unknown> = {}) =>
      text.replace(/\{(\w+)\}/g, (_, key) => String(vars[key]))
  }
})
mock.module(src('store/format'), { exports: { timeOf: () => '14:00' } })
mock.module(src('screens/call/state/calls'), {
  exports: { nameOf: (_: string, key: string) => (key === 'dan' ? 'Daniel' : key) }
})
mock.module(src('screens/call/state/toast'), { exports: { toast() {} } })
mock.module(src('screens/call/lib/questions'), {
  exports: { cleanView: () => ({}), minutesOf: () => ({}) }
})

const { transcriptText } = await import('../src/screens/call/parts/notesExport.ts')

test('a voice a computer named is that person, not the owner of the computer', () => {
  const at = 1000
  const text = transcriptText(
    'room',
    {
      startedAt: at,
      endedAt: at + 60000,
      people: [{ key: 'dan' }],
      segments: [
        { key: 'dan', startMs: 0, endMs: 1000, text: 'Hello.' },
        { key: 'dan', voice: 2, name: 'Ana', startMs: 1200, endMs: 2000, text: 'Hi.' },
        { key: 'dan', voice: 2, name: 'Ana', startMs: 2100, endMs: 3000, text: 'Shall we?' }
      ]
    },
    'Standup'
  )
  const said = text.split('\n').filter((line) => /Daniel|Ana/.test(line))
  assert.equal(said.length, 2)
  assert.match(said[0], /Daniel/)
  assert.match(said[0], /Hello\./)
  assert.match(said[1], /Ana/)
  assert.match(said[1], /Hi\. Shall we\?/)
})
