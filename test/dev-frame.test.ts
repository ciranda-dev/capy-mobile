import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (path: string) => fs.readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')

// bus.ts reads the package's JSON as Metro does, which Node can't import here: read as text
test('a dev frame is injected in a dev build only', () => {
  const bus = read('worker/bus.ts')
  const body = bus.slice(bus.indexOf('export function devFrame'))
  assert.match(
    body,
    /^export function devFrame\(message: Message\) \{\n {2}if \(!__DEV__\) return\n/
  )
})

test('the frame dev link sits behind the dev links’ own __DEV__ guard', () => {
  const nav = read('navigation/Navigator.tsx')
  const links = nav.slice(nav.indexOf('function useDevLinks'))
  const guard = links.indexOf('if (!__DEV__) return')
  assert.ok(guard > 0 && guard < links.indexOf("path === 'frame'"))
})
