import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
mock.module('react-native', { exports: { Alert: { alert: () => {} } } })
mock.module(src('i18n'), { exports: { t: (text: string) => text } })

const { confirm, setConfirmHost } = await import('../src/ui/confirm.ts')

test('a second question answers the first one as Cancel', async () => {
  const shown: any[] = []
  setConfirmHost((asking) => shown.push(asking))
  const first = confirm({ title: 'First?', action: 'Go' })
  const second = confirm({ title: 'Second?', action: 'Go' })
  assert.equal(await first, false)
  shown.filter(Boolean).pop().answer(true)
  assert.equal(await second, true)
  assert.deepEqual(
    shown.map((one) => one?.title ?? null),
    ['First?', null, 'Second?', null]
  )
})
