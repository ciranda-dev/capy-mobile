import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const SRC = path.join(import.meta.dirname, '..', 'src')
const CALL = /require\('(\.[^']*)'\)\.(\w+)\(/g

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) return sources(file)
    return /\.tsx?$/.test(entry.name) ? [file] : []
  })
}

function resolve(from: string, spec: string) {
  const base = path.resolve(path.dirname(from), spec)
  const tries = [base + '.ts', base + '.tsx', path.join(base, 'index.ts')]
  return tries.find((file) => fs.existsSync(file))
}

test('every lazily required name is exported by its module', () => {
  for (const file of sources(SRC)) {
    for (const [, spec, name] of fs.readFileSync(file, 'utf8').matchAll(CALL)) {
      const target = resolve(file, spec)
      const where = `${path.relative(SRC, file)}: require('${spec}').${name}`
      assert.ok(target, `${where}: no such module`)
      const exported = new RegExp(`export (async )?(function|const|let) ${name}\\b`)
      assert.ok(exported.test(fs.readFileSync(target, 'utf8')), `${where}: not exported`)
    }
  }
})
