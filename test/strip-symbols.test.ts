import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const { SCRIPT, addStripPhase } = require('../plugins/with-strip-symbols.js')

function addon(dir: string, name: string) {
  fs.mkdirSync(dir, { recursive: true })
  const source = path.join(os.tmpdir(), name + '-' + process.pid + '.c')
  fs.writeFileSync(
    source,
    'static int helper(int x) { return x * 2; }\nint addon_register(int x) { return helper(x); }\n'
  )
  const bin = path.join(dir, name)
  execFileSync('xcrun', ['clang', '-g', '-dynamiclib', '-o', bin, source])
  fs.rmSync(bin + '.dSYM', { recursive: true, force: true })
  return bin
}

function bundle(dir: string, name: string, type: string) {
  const bin = addon(dir, name)
  execFileSync('plutil', ['-create', 'xml1', path.join(dir, 'Info.plist')])
  for (const [key, value] of [
    ['CFBundleExecutable', name],
    ['CFBundleIdentifier', 'dev.test.' + name],
    ['CFBundlePackageType', type]
  ]) {
    execFileSync('plutil', ['-insert', key, '-string', value, path.join(dir, 'Info.plist')])
  }
  return bin
}

const framework = (parent: string, name: string) =>
  bundle(path.join(parent, name + '.framework'), name, 'FMWK')

const run = (dir: string, identity: string) =>
  spawnSync('/bin/sh', ['-c', SCRIPT], {
    env: {
      ...process.env,
      CONFIGURATION: 'Release',
      TARGET_BUILD_DIR: dir,
      WRAPPER_NAME: 'Capy.app',
      DWARF_DSYM_FOLDER_PATH: dir,
      EXPANDED_CODE_SIGN_IDENTITY: identity
    },
    encoding: 'utf8'
  })

test(
  'Release strips embedded code, keeps a dSYM each and the exports, and signs it again',
  { skip: process.platform !== 'darwin' },
  () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capy strip '))
    const app = path.join(dir, 'Capy.app')
    const phone = framework(path.join(app, 'Frameworks'), 'addon')
    const loose = addon(path.join(app, 'Frameworks'), 'libloose.dylib')
    bundle(path.join(app, 'Watch', 'CapyWatch.app'), 'CapyWatch', 'APPL')
    const watch = framework(path.join(app, 'Watch', 'CapyWatch.app', 'Frameworks'), 'addon')
    const helper = addon(path.join(app, 'Frameworks', 'addon.framework'), 'libhelper.dylib')
    const nested = addon(path.join(app, 'Frameworks', 'addon.framework', 'Data.bundle'), 'Data')
    // a dSYM left by an earlier build of another version
    fs.mkdirSync(
      path.join(
        dir,
        'Watch-addon.framework.dSYM',
        'addon.framework-libhelper.dylib.dSYM',
        'Contents',
        'Resources',
        'DWARF'
      ),
      {
        recursive: true
      }
    )

    const debug = spawnSync('/bin/sh', ['-c', SCRIPT], {
      env: {
        ...process.env,
        CONFIGURATION: 'Debug',
        TARGET_BUILD_DIR: dir,
        WRAPPER_NAME: 'Capy.app'
      }
    })
    assert.equal(debug.status, 0)
    assert.match(
      execFileSync('xcrun', ['nm', phone], { encoding: 'utf8' }),
      /_helper/,
      'Debug keeps everything'
    )

    const release = run(dir, '-')
    assert.equal(release.status, 0, release.stdout + release.stderr)
    for (const bin of [phone, loose, watch, helper, nested]) {
      const symbols = execFileSync('xcrun', ['nm', bin], { encoding: 'utf8' })
      assert.match(symbols, /_addon_register/, 'what a loader looks up stays')
      assert.doesNotMatch(symbols, /_helper/, 'local symbols go')
      execFileSync('codesign', ['--verify', bin])
    }
    execFileSync('codesign', ['--verify', path.join(app, 'Watch', 'CapyWatch.app')])
    execFileSync('codesign', [
      '--verify',
      '--strict',
      path.join(app, 'Frameworks', 'addon.framework')
    ])
    for (const name of [
      'addon.framework.dSYM',
      'Frameworks_libloose.dylib.dSYM',
      'Watch-addon.framework.dSYM'
    ]) {
      const dwarf = path.join(dir, name, 'Contents', 'Resources', 'DWARF')
      assert.ok(fs.readdirSync(dwarf).length > 0, name + ' holds the debug info')
    }
    fs.rmSync(dir, { recursive: true, force: true })
  }
)

test('a signature that fails stops the build', { skip: process.platform !== 'darwin' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capy-strip-'))
  framework(path.join(dir, 'Capy.app', 'Frameworks'), 'addon')
  assert.notEqual(run(dir, 'No Such Identity For Capy').status, 0)
  fs.rmSync(dir, { recursive: true, force: true })
})

const PBXPROJ = `// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n\tclasses = {\n\t};\n\tobjectVersion = 54;\n\tobjects = {\n\n/* Begin PBXNativeTarget section */\n\t\t13B07F861A680F5B00A75B9A /* Capy */ = {\n\t\t\tisa = PBXNativeTarget;\n\t\t\tbuildPhases = (\n\t\t\t);\n\t\t\tname = Capy;\n\t\t\tproductType = "com.apple.product-type.application";\n\t\t};\n/* End PBXNativeTarget section */\n\n/* Begin PBXProject section */\n\t\t83CBB9F71A601CBA00E9B192 /* Project object */ = {\n\t\t\tisa = PBXProject;\n\t\t\ttargets = (\n\t\t\t\t13B07F861A680F5B00A75B9A /* Capy */,\n\t\t\t);\n\t\t};\n/* End PBXProject section */\n\t};\n\trootObject = 83CBB9F71A601CBA00E9B192 /* Project object */;\n}\n`

test('the strip phase runs every build without a warning, also in a project made before', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capy-strip-'))
  const file = path.join(dir, 'project.pbxproj')
  fs.writeFileSync(file, PBXPROJ)
  const project = require('xcode').project(file).parseSync()
  const phases = () =>
    Object.values(project.hash.project.objects.PBXShellScriptBuildPhase || {}).filter(
      (phase: any) => typeof phase === 'object'
    ) as any[]
  addStripPhase(project)
  assert.equal(phases().length, 1)
  assert.equal(phases()[0].alwaysOutOfDate, 1)
  delete phases()[0].alwaysOutOfDate
  addStripPhase(project)
  assert.equal(phases().length, 1, 'added once')
  assert.equal(phases()[0].alwaysOutOfDate, 1)
  fs.rmSync(dir, { recursive: true, force: true })
})
