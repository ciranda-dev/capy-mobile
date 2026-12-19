const fs = require('fs')
const os = require('os')
const path = require('path')
const crypto = require('crypto')
const { execFileSync } = require('child_process')

const ROOT = path.join(__dirname, '..')
const args = process.argv.slice(2)
const OUT = path.resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : 'out')
const app = readJSON(path.join(ROOT, 'package.json'))
const native = readJSON(path.join(__dirname, 'notices', 'native.json'))
const NAME = `capy-mobile-${app.version}-lgpl-sources`

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'capy-lgpl-'))
const top = path.join(work, NAME)
try {
  const done = Object.entries(native.libraries)
    .filter(([, lib]) => lib.lgpl)
    .map(([id, lib]) => library(id, lib))
  fs.writeFileSync(path.join(top, 'README.txt'), readme(done))
  fs.mkdirSync(OUT, { recursive: true })
  const tarball = path.join(OUT, NAME + '.tar.gz')
  execFileSync('tar', ['-czf', tarball, '-C', work, NAME])
  const sum = crypto.createHash('sha256').update(fs.readFileSync(tarball)).digest('hex')
  console.log(`${tarball} · ${(fs.statSync(tarball).size / 1e6).toFixed(1)} MB · sha256 ${sum}`)
} finally {
  fs.rmSync(work, { recursive: true, force: true })
}

function library(id, lib) {
  const folder = `${lib.name}-${String(lib.version).split(' ')[0]}`
  const dir = path.join(top, folder)
  console.log(`${lib.name} ${lib.version}: ${lib.git} at ${lib.ref}`)
  checkout(lib.git, lib.ref, path.join(dir, 'source'))
  const builds = []
  for (const [name, addon] of Object.entries(native.addons)) {
    const part = addon.contains.find((entry) => entry.lib === id)
    if (!part) continue
    const at = path.join(ROOT, 'node_modules', name)
    const version = readJSON(path.join(at, 'package.json')).version
    if (version !== addon.version) {
      throw new Error(`${name} is ${version} and native.json says ${addon.version}: update it`)
    }
    fs.cpSync(at, path.join(dir, 'build', `${name}-${version}`), {
      recursive: true,
      filter: (file) =>
        !/^(prebuilds|node_modules)$/.test(path.relative(at, file).split(path.sep)[0])
    })
    const port = part.port || ''
    const patched = !!port && fs.existsSync(path.join(at, port, 'patches'))
    builds.push({ name, version, port, patched })
  }
  fs.writeFileSync(path.join(dir, 'HOW-IT-WAS-BUILT.txt'), howBuilt(lib, builds))
  return { folder, lib, builds }
}

function checkout(git, ref, dest) {
  const repo = path.join(work, 'repo-' + crypto.randomBytes(4).toString('hex'))
  execFileSync('git', ['init', '-q', repo])
  execFileSync('git', ['-C', repo, 'fetch', '-q', '--depth', '1', git, ref])
  execFileSync('git', ['-C', repo, 'archive', '--format=tar', '-o', repo + '.tar', 'FETCH_HEAD'])
  fs.mkdirSync(dest, { recursive: true })
  execFileSync('tar', ['-xf', repo + '.tar', '-C', dest])
  fs.rmSync(repo, { recursive: true, force: true })
  fs.rmSync(repo + '.tar')
}

function howBuilt(lib, builds) {
  const lines = [
    `${lib.name} ${lib.version}. License: ${lib.license} (its COPYING, in source/).`,
    '',
    `source/ is ${lib.git} at ${lib.ref}, without its git history.`,
    ''
  ]
  for (const { name, version, port, patched } of builds) {
    lines.push(
      `${name} ${version} builds it and links it statically into its addon (build/${name}-${version}/).`,
      `  The configure arguments are the args of ${port ? port + '/port.cmake' : 'CMakeLists.txt'}` +
        (patched
          ? `, and the patches it applies, in order, the PATCHES there (${port}/patches/).`
          : '; it applies no patches.'),
      `  To use a modified ${lib.name}: in the addon's repository at that version, point its`,
      '  declare_port at your copy, then npm install, bare-make generate, bare-make build and',
      `  bare-make install (its README). Put the addon it makes in place of node_modules/${name}/`,
      "  prebuilds/<host>/ in a checkout of Capy's phone app, link it with npm run link:ios or",
      "  npm run link:android, and build the app again (the README's Build from source).",
      ''
    )
  }
  return lines.join('\n')
}

function readme(done) {
  return [
    `Capy for iOS and Android ${app.version}: the source of its LGPL libraries`,
    '',
    'Capy is open-source software, Copyright © 2026 Ciranda, under the AGPL-3.0-only. It uses these',
    'libraries, inside the Bare addons its worklets load, under the GNU Lesser General Public',
    'License. Each folder has the library at the exact version this version of Capy ships, how it',
    'was built (HOW-IT-WAS-BUILT.txt) and the build files that built it.',
    '',
    ...done.map(
      ({ folder, lib, builds }) =>
        `  ${folder}/  ${lib.name} ${lib.version}, ${lib.license}, in ` +
        builds.map((build) => `${build.name} ${build.version}`).join(', ')
    ),
    '',
    'The licenses of these and every other component Capy includes are in Settings > About >',
    'Open-source licenses.',
    ''
  ].join('\n')
}

function readJSON(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}
