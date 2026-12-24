import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { fetchApp, urlOf, SCRIPT } = require('../plugins/with-watch-app.js')

function zipOfApp(root: string) {
  const app = path.join(root, 'make', 'CapyWatch.app')
  fs.mkdirSync(app, { recursive: true })
  fs.writeFileSync(path.join(app, 'Info.plist'), '<plist/>')
  execFileSync('zip', ['-qr', path.join(root, 'app.zip'), 'CapyWatch.app'], {
    cwd: path.dirname(app)
  })
  return fs.readFileSync(path.join(root, 'app.zip'))
}

async function serving(files: Record<string, Buffer>) {
  const server = http.createServer((req, res) => {
    const body = files[req.url || '']
    res.writeHead(body ? 200 : 404)
    res.end(body)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as { port: number }
  return { base: 'http://127.0.0.1:' + port, close: () => server.close() }
}

test('the watch app of the pinned release, from the address capy-watch’s release names', () => {
  assert.equal(
    urlOf('https://github.com/ciranda-dev/capy-watch/releases/download', '0.1.0', 'watchos'),
    'https://github.com/ciranda-dev/capy-watch/releases/download/v0.1.0/CapyWatch-0.1.0-watchos.zip'
  )
})

test('a zip with the pinned SHA-256 is unpacked; any other stops the prebuild', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capy-watch-'))
  const zip = zipOfApp(root)
  const sha = crypto.createHash('sha256').update(zip).digest('hex')
  const server = await serving({ '/v0.1.0/CapyWatch-0.1.0-watchsimulator.zip': zip })
  try {
    const dir = path.join(root, 'ios', 'CapyWatch')
    const pin = { version: '0.1.0', sha256: { watchos: sha, watchsimulator: sha } }
    const app = await fetchApp(dir, pin, 'watchsimulator', server.base)
    assert.equal(app, path.join(dir, 'watchsimulator', 'CapyWatch.app'))
    assert.ok(fs.existsSync(path.join(app, 'Info.plist')))
    assert.ok(!fs.existsSync(path.join(dir, 'watchsimulator.zip')), 'the zip is not kept')

    const other = { ...pin, sha256: { ...pin.sha256, watchsimulator: '0'.repeat(64) } }
    await assert.rejects(fetchApp(dir, other, 'watchsimulator', server.base), /not the pinned one/)
    await assert.rejects(fetchApp(dir, pin, 'watchos', server.base), /HTTP 404/)
  } finally {
    server.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('the build embeds the app for its own SDK, with the iPhone app’s version and build', () => {
  assert.match(SCRIPT, /\[ "\$PLATFORM_NAME" = iphonesimulator \] && sdk=watchsimulator/)
  assert.match(SCRIPT, /\$CONTENTS_FOLDER_PATH\/Watch/)
  assert.match(SCRIPT, /plutil -replace CFBundleShortVersionString -string "\$version"/)
  assert.match(SCRIPT, /PlugIns\/\*\.appex\/Info\.plist/)
})

test('a test build takes the zips from a folder, and still refuses one that is not the pinned build', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capy-watch-from-'))
  const zip = zipOfApp(root)
  const from = path.join(root, 'zips')
  fs.mkdirSync(from)
  fs.writeFileSync(path.join(from, 'CapyWatch-0.1.3-watchos.zip'), zip)
  const sha = crypto.createHash('sha256').update(zip).digest('hex')
  const dir = path.join(root, 'ios')
  await fetchApp(dir, { version: '0.1.3', from, sha256: { watchos: sha } }, 'watchos')
  assert.ok(fs.existsSync(path.join(dir, 'watchos', 'CapyWatch.app', 'Info.plist')))
  await assert.rejects(
    fetchApp(dir, { version: '0.1.3', from, sha256: { watchos: '0'.repeat(64) } }, 'watchos'),
    /not the pinned one/
  )
  fs.rmSync(root, { recursive: true, force: true })
})
