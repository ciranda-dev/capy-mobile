import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const SCRIPT = path.join(import.meta.dirname, '..', 'scripts', 'extension-defer.js')

function appWith(installed: boolean) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capy-extension-'))
  fs.mkdirSync(path.join(dir, 'scripts'))
  fs.copyFileSync(SCRIPT, path.join(dir, 'scripts', 'extension-defer.js'))
  if (installed) {
    const home = path.join(dir, 'node_modules', 'capy-enterprise')
    fs.mkdirSync(home, { recursive: true })
    fs.writeFileSync(path.join(home, 'package.json'), '{"main":"index.js"}')
    fs.writeFileSync(path.join(home, 'index.js'), '')
  }
  try {
    return execFileSync('node', [path.join(dir, 'scripts', 'extension-defer.js')], {
      encoding: 'utf8'
    })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('the worker’s extension is packed when it is installed, and deferred when it isn’t', () => {
  assert.equal(appWith(true), '')
  assert.equal(appWith(false), '--defer capy-enterprise')
})
