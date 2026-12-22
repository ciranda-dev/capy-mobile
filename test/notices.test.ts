import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const read = require('../scripts/notices/read.js')

test('a license expression is allowed by any branch of an OR and every part of an AND', () => {
  const { parse, allowed, elect, idsOf } = read
  assert.equal(allowed(parse('MIT')), true)
  assert.equal(allowed(parse('GPL-3.0-only')), false)
  assert.equal(allowed(parse('AGPL-3.0-only')), false)
  assert.equal(allowed(parse('BSD-3-Clause OR GPL-2.0')), true)
  assert.equal(elect(parse('GPL-2.0 OR BSD-3-Clause')), 'BSD-3-Clause')
  assert.equal(allowed(parse('MIT AND OFL-1.1')), true)
  assert.equal(allowed(parse('MIT AND SSPL-1.0')), false)
  assert.equal(allowed(parse('(MIT OR Apache-2.0) AND (Zlib OR BUSL-1.1)')), true)
  assert.equal(elect(parse('MIT/Apache-2.0')), 'MIT', "Cargo's slash is an OR")
  assert.deepEqual(idsOf(parse('Apache-2.0 WITH LLVM-exception')), ['Apache-2.0', 'LLVM-exception'])
  assert.equal(allowed(parse('UNLICENSED')), false)
  assert.equal(allowed(parse('SEE LICENSE IN LICENSE')), false)
  assert.ok(
    read.FORBIDDEN.test('LGPL-2.1-or-later') === false,
    'the LGPL is for native.json to name'
  )
  assert.ok(read.FORBIDDEN.test('GPL-2.0-only'))
})

test('a malformed expression is no license, and a native library may have a few more', () => {
  const { parse, allowed } = read
  assert.equal(allowed(parse('MIT GPL-3.0')), false, 'a word left over')
  assert.equal(allowed(parse('MIT OR')), false, 'a missing word')
  assert.equal(allowed(parse('(MIT OR Apache-2.0')), false, 'an open parenthesis')
  assert.equal(allowed(parse('MIT AND ()')), false)
  assert.equal(allowed(parse('')), false)
  assert.equal(allowed(parse('(MIT OR Apache-2.0) AND Zlib')), true)
  const native = (id: string) => id === 'IJG'
  assert.equal(allowed(parse('IJG AND BSD-3-Clause')), false)
  assert.equal(allowed(parse('IJG AND BSD-3-Clause'), native), true)
  assert.equal(allowed(parse('Apache-2.0 WITH LLVM-exception')), true)
  assert.ok(read.isBinary(Buffer.from('!<arch>\n')), 'a static archive is compiled code')
})

function bundle(files: Record<string, string>) {
  let offset = 0
  const entries: Record<string, { offset: number; length: number; mode: number }> = {}
  for (const [key, data] of Object.entries(files)) {
    entries[key] = { offset, length: Buffer.byteLength(data), mode: 0o644 }
    offset += Buffer.byteLength(data)
  }
  const header = JSON.stringify({ version: 0, files: entries })
  const body = Buffer.byteLength(header) + header + Object.values(files).join('')
  return `module.exports = ${JSON.stringify(body)}\n`
}

test("a worklet bundle's packages are the package.json files it carries, wherever they are", () => {
  const text = bundle({
    '/workers/main.js': 'require("hypercore")',
    '/node_modules/hypercore/index.js': 'module.exports = 1',
    '/node_modules/hypercore/package.json': '{"name":"hypercore","version":"11.0.0"}',
    '/node_modules/@qvac/fabric-ios/package.json': '{"name":"@qvac/fabric-ios","version":"0.22.0"}',
    '/node_modules/a/node_modules/b/package.json': '{"name":"b","version":"1.0.0"}',
    '/node_modules/capy-worker/spec/package.json': '{"name":"not-a-package"}'
  })
  const { packages, files } = read.bundleOf(text)
  assert.deepEqual(
    packages.map(({ key, pkg }: any) => `${key} ${pkg.name}@${pkg.version}`).sort(),
    [
      '/node_modules/@qvac/fabric-ios @qvac/fabric-ios@0.22.0',
      '/node_modules/a/node_modules/b b@1.0.0',
      '/node_modules/hypercore hypercore@11.0.0'
    ]
  )
  assert.equal(files.get('/workers/main.js').toString(), 'require("hypercore")')
})

test("a Metro source map's packages are the folders its sources come from", () => {
  const map = {
    sources: [
      '__prelude__',
      '\u0000polyfill:external-require',
      '/index.ts',
      '/src/App.tsx',
      '/../clean/node_modules/react-native/Libraries/Text/Text.js',
      '/../clean/node_modules/react-native/index.js',
      '/../clean/node_modules/expo/node_modules/@expo/cli/build/require.js'
    ]
  }
  assert.deepEqual(read.packagesOfMap(map, '/work/app'), [
    '/work/clean/node_modules/react-native',
    '/work/clean/node_modules/expo/node_modules/@expo/cli'
  ])
})

test('an indexed source map reads the sources of every section', () => {
  const section = (sources: string[]) => ({ offset: { line: 0, column: 0 }, map: { sources } })
  const map = {
    sections: [
      section(['__prelude__']),
      section(['/node_modules/react-native/index.js']),
      section(['/src/App.tsx', '/node_modules/react-native/Libraries/Text/Text.js'])
    ]
  }
  assert.deepEqual(read.packagesOfMap(map, '/work/app'), ['/work/app/node_modules/react-native'])
})

test("Podfile.lock's pods, a subspec as its pod, and where a local one is", () => {
  const lock = [
    'PODS:',
    '  - CapyLock (1.0.0):',
    '    - ExpoModulesCore',
    '  - ExpoCamera (55.0.23):',
    '    - ExpoModulesCore',
    '  - ExpoFont (58.0.12):',
    '    - ExpoModulesCore',
    '  - libwebp (1.6.0):',
    '    - libwebp/demux (= 1.6.0)',
    '  - libwebp/demux (1.6.0)',
    '  - "ZXingObjC/Core (3.6.9)"',
    '',
    'DEPENDENCIES:',
    '  - "CapyLock (from `../modules/capy-lock/ios`)"',
    '',
    'SPEC REPOS:',
    '  trunk:',
    '    - libwebp',
    '',
    'EXTERNAL SOURCES:',
    '  CapyLock:',
    '    :path: "../modules/capy-lock/ios"',
    '  ExpoCamera:',
    '    :path: "../node_modules/expo-camera/ios"',
    '  ExpoFont:',
    '    :podspec: "../node_modules/expo-font/ios/ExpoFont.podspec"',
    '',
    'SPEC CHECKSUMS:',
    '  CapyLock: 0000'
  ].join('\n')
  assert.deepEqual(read.podsOf(lock), [
    { name: 'CapyLock', version: '1.0.0', path: '../modules/capy-lock/ios' },
    { name: 'ExpoCamera', version: '55.0.23', path: '../node_modules/expo-camera/ios' },
    {
      name: 'ExpoFont',
      version: '58.0.12',
      path: '../node_modules/expo-font/ios/ExpoFont.podspec'
    },
    { name: 'libwebp', version: '1.6.0' },
    { name: 'ZXingObjC', version: '3.6.9' }
  ])
  assert.equal(
    read.packageDir('/a/node_modules/expo/node_modules/@expo/log-box/android'),
    '/a/node_modules/expo/node_modules/@expo/log-box'
  )
})

test("a precompiled pod's Swift packages, from its package's spm.config.json", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capy-spm-'))
  const product = (podName: string, spmPackages: object[]) => ({ podName, spmPackages })
  fs.writeFileSync(
    path.join(dir, 'spm.config.json'),
    JSON.stringify({
      products: [
        product('ExpoCamera', []),
        product('ExpoCameraBarcodeScanning', [
          {
            productName: 'ZXingObjC',
            version: { revision: '510db5f6ed293bf2f9e1905d3b8268c502f3fb55' }
          },
          { productName: 'SDWebImage', version: { exact: '5.21.6' } }
        ])
      ]
    })
  )
  assert.deepEqual(read.spmPackagesOf(dir, 'ExpoCameraBarcodeScanning'), [
    { name: 'ZXingObjC', version: '510db5f' },
    { name: 'SDWebImage', version: '5.21.6' }
  ])
  assert.deepEqual(read.spmPackagesOf(dir, 'ExpoCamera'), [])
  assert.deepEqual(read.spmPackagesOf(path.join(dir, 'none'), 'ExpoFont'), [])
  fs.rmSync(dir, { recursive: true })
})

test("a package's own native files make it native, the app's Gradle output in it doesn't", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capy-native-'))
  fs.mkdirSync(path.join(dir, 'android', 'build', 'outputs'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'android', 'build', 'outputs', 'lib.aar'), '')
  fs.mkdirSync(path.join(dir, 'android', '.cxx', 'arm64-v8a'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'android', '.cxx', 'arm64-v8a', 'lib.a'), '\x7fELF\x00\x00')
  assert.equal(read.isNative(dir), false)
  fs.mkdirSync(path.join(dir, 'android', 'libs'))
  fs.writeFileSync(path.join(dir, 'android', 'libs', 'lib.aar'), '')
  assert.equal(read.isNative(dir), true)
  fs.rmSync(dir, { recursive: true })
})

test("a Swift package's version, from the workspace's Package.resolved", () => {
  const resolved = JSON.stringify({
    pins: [
      { identity: 'bare-kit-swift', state: { revision: 'abc', version: '2.6.1' } },
      { identity: 'other', state: { revision: 'def' } }
    ],
    version: 3
  })
  assert.equal(read.swiftPackageOf(resolved, 'bare-kit-swift'), '2.6.1')
  assert.equal(read.swiftPackageOf(resolved, 'other'), null)
  assert.equal(read.swiftPackageOf(resolved, 'missing'), null)
})

test("the Android release's artifacts, each in the longest family that holds it", () => {
  const text = [
    '# List of SDK dependencies of this app',
    'library {',
    '  maven_library {',
    '    groupId: "androidx.camera"',
    '    artifactId: "camera-core"',
    '    version: "1.5.1"',
    '  }',
    '  digests {',
    '    sha256: "\\033"',
    '  }',
    '}',
    'library {',
    '  maven_library {',
    '    groupId: "com.google.android.gms"',
    '    artifactId: "play-services-base"',
    '    version: "18.5.0"',
    '  }',
    '}'
  ].join('\n')
  const artifacts = read.artifactsOf(text)
  assert.deepEqual(artifacts, [
    { group: 'androidx.camera', artifact: 'camera-core', version: '1.5.1' },
    { group: 'com.google.android.gms', artifact: 'play-services-base', version: '18.5.0' }
  ])
  const families = [
    { group: 'androidx' },
    { group: 'com.google' },
    { group: 'com.google.android.gms' }
  ]
  assert.equal(read.familyOf(families, 'androidx.camera').group, 'androidx')
  assert.equal(read.familyOf(families, 'com.google.android.gms').group, 'com.google.android.gms')
  assert.equal(read.familyOf(families, 'com.googlex'), undefined, 'a family is a whole group')
  assert.equal(read.familyOf(families, 'org.jetbrains'), undefined)
})

test("a license file is its standard text whatever its holder's lines and its wrapping", () => {
  const standard = 'Permission is hereby granted, free of charge,\nto any person obtaining a copy.'
  const copy =
    'The MIT License (MIT)\n\nCopyright (c) 2024 Holepunch Inc\n\nPermission is hereby\ngranted, free of charge, to any person obtaining a copy.\n'
  assert.ok(read.bodyOf(copy).includes(read.bodyOf(standard)))
  assert.ok(!read.bodyOf(copy).includes('holepunch'))
  assert.deepEqual(read.copyrightLines(copy), ['Copyright (c) 2024 Holepunch Inc'])
  assert.deepEqual(read.copyrightLines('Copyright [yyyy] [name of copyright owner]'), [])
  const apache =
    'the Licensor and subsequently incorporated within the Work.\ncopyright notice that is included'
  assert.ok(read.bodyOf(apache).includes('copyright notice'), 'a wrapped line is not a holder')
})

test('each phone lists one version of every part of Bare Kit it ships', () => {
  const licenses = require('../src/screens/settings/licenses.json')
  const versions = new Map()
  for (const section of licenses.sections) {
    for (const item of section.items) {
      if (!item.in?.some((place: string) => place.startsWith('Bare Kit '))) continue
      for (const platform of item.platforms || ['ios', 'android']) {
        const key = platform + ' ' + item.name
        versions.set(key, new Set([...(versions.get(key) || []), item.version]))
      }
    }
  }
  assert.ok(versions.size > 0)
  for (const [key, set] of versions) assert.equal(set.size, 1, key + ': ' + [...set].join(', '))
})

test('every Rust crate and native library Capy lists has its license text in the tree', () => {
  const { parse, allowed } = read
  const data = path.join(import.meta.dirname, '..', 'scripts', 'notices')
  const native = JSON.parse(fs.readFileSync(path.join(data, 'native.json'), 'utf8'))
  const fixed = JSON.parse(fs.readFileSync(path.join(data, 'fixed.json'), 'utf8'))
  const withCrates = [
    ...Object.entries(native.libraries)
      .filter(([, lib]: [string, any]) => lib.crates)
      .map(([id]) => id),
    ...fixed.code.filter((entry: any) => entry.crates).map((entry: any) => entry.id)
  ]
  assert.ok(withCrates.includes('deepfilternet'), 'libDF lists its crates')
  for (const id of withCrates) {
    const crates = JSON.parse(fs.readFileSync(path.join(data, 'native', id, 'crates.json'), 'utf8'))
    assert.ok(crates.length > 0, id)
    const lock =
      id === 'deepfilternet'
        ? fs.readFileSync(path.join(data, '..', 'deepfilternet', 'Cargo.lock'), 'utf8')
        : null
    for (const crate of crates) {
      assert.ok(allowed(parse(crate.license)), crate.name + ' ' + crate.license)
      assert.ok(
        read.idsOf(parse(crate.license)).includes(crate.elected),
        crate.name + ' is offered under ' + crate.elected
      )
      if (lock) {
        assert.ok(
          lock.includes(`name = "${crate.name}"\nversion = "${crate.version}"`),
          crate.name + ' ' + crate.version + ' is the pinned one'
        )
      }
      assert.ok(crate.files.length > 0, crate.name + ' has a license file')
      for (const file of crate.files) {
        assert.ok(fs.existsSync(path.join(data, 'native', id, 'crates', file)), file)
      }
    }
  }
  for (const [id, lib] of Object.entries(native.libraries) as [string, any][]) {
    for (const name of Object.keys(lib.files || {})) {
      const local = name.replace(/[^A-Za-z0-9._-]+/g, '_')
      assert.ok(fs.existsSync(path.join(data, 'native', id, local)), id + '/' + local)
    }
  }
})
