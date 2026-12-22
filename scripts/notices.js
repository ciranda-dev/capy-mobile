const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { execFileSync } = require('child_process')
const read = require('./notices/read')

const { parse, idsOf, allowed, elect, unique, readJSON, readText } = read
const ROOT = path.join(__dirname, '..')
const DATA = path.join(__dirname, 'notices')
const OUT = path.join(ROOT, 'src', 'screens', 'settings', 'licenses.json')
const OWN = /^(capy-worker|capy-enterprise|@ciranda\/.+)$/
const NAMES = {
  'Apache-2.0': 'Apache License 2.0',
  MIT: 'MIT License',
  ISC: 'ISC License',
  'BSD-2-Clause': 'BSD 2-Clause License',
  'BSD-3-Clause': 'BSD 3-Clause License',
  '0BSD': 'BSD Zero Clause License',
  Unlicense: 'The Unlicense',
  'CC0-1.0': 'Creative Commons Zero 1.0',
  Zlib: 'zlib License',
  'LGPL-2.1-or-later': 'GNU Lesser General Public License 2.1',
  'LGPL-3.0-or-later': 'GNU Lesser General Public License 3.0',
  'MPL-2.0': 'Mozilla Public License 2.0',
  'OFL-1.1': 'SIL Open Font License 1.1',
  'Unicode-3.0': 'Unicode License v3',
  'BSL-1.0': 'Boost Software License 1.0',
  'LLVM-exception': 'LLVM Exception',
  'BlueOak-1.0.0': 'Blue Oak Model License 1.0.0',
  'Python-2.0': 'Python License 2.0',
  'Llama-3.2-Community-License': 'Llama 3.2 Community License',
  'Llama-3.2-Acceptable-Use-Policy': 'Llama 3.2 Acceptable Use Policy',
  'Gemma-Terms-of-Use': 'Gemma Terms of Use',
  'Gemma-Prohibited-Use-Policy': 'Gemma Prohibited Use Policy',
  'QVAC-Model-Use-Restrictions': 'QVAC model use restrictions',
  'OpenAI-Whisper-MIT': 'MIT License (Whisper, OpenAI)',
  'Silero-VAD-MIT': 'MIT License (Silero VAD)'
}
const NATIVE = new Set(['IJG', 'libpng-2.0', 'libtiff', 'FTL', 'BSD-3-Clause-Clear', 'Unicode-3.0'])
const SECTIONS = 'capy lgpl native ios android google npm code data included models'.split(' ')
const BUNDLES = [
  { file: 'src/worker.bundle.js', place: 'the worker' },
  { file: 'src/media/worklet.bundle.js', place: 'the media worklet' },
  { file: 'src/ai/qvac.bundle.js', place: 'the AI worklet' },
  { file: 'src/pdf/pdf.bundle.js', place: 'the PDF worklet', platforms: ['android'] }
]
const BOTH = ['ios', 'android']
const SDK = 'android/app/build/outputs/sdk-dependencies/release/sdkDependencies.txt'
const RESOLVED = 'ios/Capy.xcworkspace/xcshareddata/swiftpm/Package.resolved'

function collect(root = ROOT) {
  const app = readJSON(path.join(root, 'package.json'))
  const native = readJSON(path.join(DATA, 'native.json'))
  const fixed = readJSON(path.join(DATA, 'fixed.json'))
  const models = readJSON(path.join(DATA, 'models.json'))
  const rn = readJSON(path.join(root, 'node_modules', 'react-native', 'package.json')).version
  const releases = String(app.capy?.releases || '').replace(/\/+$/, '')
  const tarball = `capy-mobile-${app.version}-lgpl-sources.tar.gz`
  const sourceAt = releases && `${releases}/tag/v${app.version}`
  const problems = []
  const texts = new Map()
  const sections = Object.fromEntries(SECTIONS.map((id) => [id, []]))
  const input = (rel, how) => {
    const text = readText(path.join(root, rel))
    if (!text) problems.push(`no ${rel}: ${how}`)
    return text
  }

  const addText = (text, name) => {
    const clean = String(text).replace(/\r\n/g, '\n').trim() + '\n'
    const id = 't' + crypto.createHash('sha256').update(clean).digest('hex').slice(0, 12)
    if (!texts.has(id)) texts.set(id, { name, text: clean })
    return id
  }
  const standard = (id) => {
    const text = readText(path.join(DATA, 'texts', id + '.txt'))
    if (text) return addText(text, NAMES[id] || id)
    problems.push(`no text for the license ${id} in scripts/notices/texts/`)
  }
  const known = ({ name, text }, owner, ids) => {
    const body = read.bodyOf(text)
    const id = ids.find((one) => {
      const lines = readText(path.join(DATA, 'texts', one + '.txt')).split('\n')
      const std = read.bodyOf(lines.slice(lines[0].length < 40 ? 1 : 0).join('\n'))
      return std && body.includes(std) && body.length - std.length < 80
    })
    if (id) return standard(id)
    const plain = /^(licen[cs]e|copying)(\.md|\.txt)?$/i.test(name)
    const single = ids.length === 1 && NAMES[ids[0]] && plain
    return addText(text, single ? NAMES[ids[0]] : owner + ' ' + name)
  }
  const licensed = (files, owner, license) => {
    const tree = parse(license)
    const ids = files.map((file) => known(file, owner, idsOf(tree)))
    if (!files.some((file) => !/^notice/i.test(file.name))) {
      ids.push(...idsOf(parse(elect(tree))).map(standard))
    }
    return unique(ids.filter(Boolean))
  }
  const holders = (lines, files) =>
    unique([...lines, ...files.flatMap((file) => read.copyrightLines(file.text))])
  const fixedItem = (entry, ids, extra) => ({
    id: entry.id,
    name: entry.name,
    version: entry.version || '',
    license: entry.license === 'NONE' ? 'No license declared' : entry.license,
    copyright: entry.copyright ? [entry.copyright] : [],
    url: entry.url || '',
    note: entry.note || '',
    ...(entry.platforms && { platforms: entry.platforms }),
    ...extra,
    texts: unique(ids.filter(Boolean))
  })

  sections.capy.push({
    id: 'capy',
    name: app.productName,
    version: app.version,
    license: app.license,
    copyright: ['Copyright © 2026 Ciranda'],
    url: app.homepage,
    texts: [addText(readText(path.join(root, 'LICENSE')), 'Capy license')]
  })

  const found = new Map()
  const take = (dir, pkg, place, platforms) => {
    const key = pkg.name + '@' + pkg.version
    if (!found.has(key)) found.set(key, { dir, pkg, places: new Map() })
    const places = found.get(key).places
    places.set(place, new Set([...(places.get(place) || []), ...platforms]))
  }
  const takeDir = (dir, place, platforms) =>
    take(dir, readJSON(path.join(dir, 'package.json')), place, platforms)
  for (const platform of BOTH) {
    const map = input(`out/${platform}/app.bundle.map`, 'npm run bundle:react-native')
    const dirs = map ? read.packagesOfMap(JSON.parse(map), root) : []
    for (const dir of dirs) takeDir(dir, "the app's JavaScript", [platform])
  }
  const compiled = []
  for (const { file, place, platforms = BOTH } of BUNDLES) {
    const text = input(file, 'npm run bundle:' + path.basename(file).split('.')[0])
    if (!text) continue
    const bundle = read.bundleOf(text)
    for (const { key, pkg } of bundle.packages) {
      const dir = path.join(root, key)
      const hosts = read.hostsOf(dir) || platforms
      take(
        dir,
        pkg,
        place,
        hosts.filter((one) => platforms.includes(one))
      )
    }
    for (const [key, bytes] of bundle.files) {
      const binary = /\.wasm\.js$/.test(key) || read.isBinary(bytes)
      if (key.startsWith('/node_modules/capy-worker/') && binary) {
        compiled.push({ key, bytes, platforms })
      }
    }
  }
  const lock = input('ios/Podfile.lock', 'npm run prebuild (it runs pod install)')
  const pods = lock ? read.podsOf(lock) : []
  for (const pod of pods.filter((one) => one.path?.includes('node_modules/'))) {
    const dir = read.packageDir(path.resolve(root, 'ios', pod.path))
    takeDir(dir, 'native code', ['ios'])
    for (const spm of read.spmPackagesOf(dir, pod.name)) {
      const inside = fixed.ios[spm.name]?.contains || []
      pods.push(spm, ...inside.map((name) => ({ name, version: '' })))
    }
  }
  for (const dir of autolinked(root, 'android')) takeDir(dir, 'native code', ['android'])

  const libraries = new Map()
  const use = (part, where, platforms) => {
    if (!native.libraries[part.lib]) {
      return problems.push(
        `native.json: ${where} names ${part.lib}, which isn't one of its libraries`
      )
    }
    const entry = libraries.get(part.lib) || { in: [], platforms: new Set() }
    const how = part.linking ? `, ${part.linking}ally linked` : ''
    entry.in.push(where + how + (part.note ? ` (${part.note})` : ''))
    for (const one of platforms) entry.platforms.add(one)
    libraries.set(part.lib, entry)
  }
  const worker = [...found.values()].find(({ pkg }) => pkg.name === 'capy-worker')
  for (const { key, bytes, platforms } of compiled) {
    const rel = key.replace('/node_modules/capy-worker/', '')
    if (native.worker.files[rel] !== crypto.createHash('sha256').update(bytes).digest('hex')) {
      problems.push(`capy-worker's ${rel} isn't the compiled file native.json's worker records`)
    }
    const where = `capy-worker ${worker.pkg.version} (its PDF reader, WebAssembly)`
    for (const part of native.worker.contains) use(part, where, platforms)
  }
  const sdk = input(SDK, 'a Gradle build of the release')
  const resolved = input(
    RESOLVED,
    'xcodebuild -resolvePackageDependencies -workspace ios/Capy.xcworkspace -scheme Capy'
  )
  const kotlin = read.artifactsOf(sdk || '').find((one) => one.artifact === 'bare-kit-kotlin')
  const bindings = {
    ios: resolved && read.swiftPackageOf(resolved, 'bare-kit-swift'),
    android: kotlin && kotlin.version.replace(/^v/, '')
  }
  for (const [platform, entry] of [
    ['ios', native.bareKit.swift],
    ['android', native.bareKit.kotlin]
  ]) {
    const at = bindings[platform]
    if (at && at !== entry.version) {
      problems.push(
        `the app builds ${entry.name} ${at} and native.json's bareKit was read at ${entry.version}`
      )
    }
    const where = `Bare Kit ${entry.bareKit} (${entry.name} ${entry.version})`
    for (const part of entry.contains) use(part, where, [platform])
  }
  for (const key of [...found.keys()].sort()) {
    const { dir, pkg, places } = found.get(key)
    const name = `${pkg.name}@${pkg.version}`
    const license = read.licenseOf(pkg)
    const ok = !!license && allowed(parse(license))
    if (OWN.test(pkg.name) && !ok) continue
    if (!ok) {
      problems.push(`${name} is under ${license || 'no license'}, which Capy doesn't ship`)
      continue
    }
    const files = read.licenseFiles(dir)
    const owner = read.authorOf(pkg) || 'the authors of ' + pkg.name
    const on = new Set([...places.values()].flatMap((set) => [...set]))
    const copyright = holders([], files)
    sections.npm.push({
      id: 'npm:' + name,
      name: pkg.name,
      version: pkg.version,
      license,
      copyright: copyright.length ? copyright : ['Copyright (c) ' + owner],
      url: read.repositoryOf(pkg, fixed.hosts),
      in: [...places].map(([place, set]) => place + (on.size > set.size ? ` (${label(set)})` : '')),
      ...platformsOf(on),
      texts: licensed(files, pkg.name, license)
    })
    if (!read.isNative(dir)) continue
    const entry = read.addonOf(native.addons, pkg.name)
    if (!entry || entry.version !== pkg.version) {
      problems.push(
        `${name} carries native code and native.json ${entry ? `was read at ${entry.version}` : "doesn't list it"}: read what its prebuilds contain, then update native.json`
      )
    }
    for (const part of entry?.contains || []) use(part, `${pkg.name} ${pkg.version}`, on)
  }
  for (const entry of fixed.reactNative) {
    const license = entry.offered ? `${entry.license} (offered: ${entry.offered})` : entry.license
    const ids = idsOf(parse(entry.license)).map(standard)
    const where = `react-native ${rn} (its prebuilt native code)`
    sections.native.push(fixedItem(entry, ids, { license, in: [where] }))
  }
  const cratesOf = (id, inside, places, platforms) => {
    for (const crate of readJSON(path.join(DATA, 'native', id, 'crates.json'))) {
      if (!allowed(parse(crate.license))) {
        problems.push(`the crate ${crate.name} is under ${crate.license}`)
      }
      const taken = crate.elected || elect(parse(crate.license))
      if (!idsOf(parse(crate.license)).includes(taken.split(' WITH ')[0])) {
        problems.push(`the crate ${crate.name} isn't offered under ${taken}`)
      }
      const crateFiles = (crate.files || []).map((file) => {
        const text = readText(path.join(DATA, 'native', id, 'crates', file))
        if (!text) problems.push(`no scripts/notices/native/${id}/crates/${file}`)
        return { name: path.basename(file), text }
      })
      sections.native.push({
        id: `crate:${crate.name}@${crate.version}`,
        name: crate.name + ' (Rust crate)',
        version: crate.version,
        license: taken === crate.license ? taken : `${taken} (offered: ${crate.license})`,
        copyright: holders([], crateFiles),
        url: crate.repository || '',
        in: places.map((place) => place.replace(/,.*$/, '') + ', inside ' + inside),
        ...platforms,
        texts: licensed(crateFiles, crate.name, taken)
      })
    }
  }
  for (const [id, used] of [...libraries].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const lib = native.libraries[id]
    const also = (one) =>
      NATIVE.has(one) || (/^LGPL-/.test(one) && lib.lgpl) || (/^MPL-/.test(one) && lib.mpl)
    if (!allowed(parse(lib.license), also)) {
      problems.push(`native.json: ${lib.name} is under ${lib.license}, which Capy doesn't ship`)
    }
    if (lib.lgpl && !sourceAt) {
      problems.push(`${lib.name} is under the LGPL and package.json has no capy.releases`)
    }
    const files = Object.keys(lib.files || {}).map((name) => {
      const text = readText(path.join(DATA, 'native', id, name.replace(/[^A-Za-z0-9._-]+/g, '_')))
      if (!text) problems.push(`no scripts/notices/native/${id}/${name}`)
      return { name, text }
    })
    const item = {
      id: 'lib:' + id,
      name: lib.name,
      version: lib.version || '',
      license: lib.elected ? `${lib.elected} (offered: ${lib.license})` : lib.license,
      copyright: holders(lib.copyright ? [lib.copyright] : [], files),
      url: lib.url || '',
      in: used.in,
      note: lib.note || '',
      ...platformsOf(used.platforms),
      texts: licensed(files, lib.name, lib.license)
    }
    if (lib.lgpl) item.source = `${tarball}, at ${sourceAt}`
    if (lib.mpl) item.source = lib.source || `${lib.git} at ${lib.ref}`
    sections[lib.lgpl ? 'lgpl' : 'native'].push(item)
    if (lib.crates) cratesOf(id, lib.name, used.in, platformsOf(used.platforms))
  }

  const core = pods.find((pod) => pod.name === 'React-Core')
  if (core && core.version !== rn) {
    problems.push(`ios/Podfile.lock is React Native ${core.version}, node_modules ${rn}: prebuild`)
  }
  for (const pod of pods.filter((one) => !one.path || fixed.ios[one.name])) {
    const entry = fixed.ios[pod.name]
    if (!entry) problems.push(`the pod ${pod.name} ${pod.version} isn't in fixed.json's ios`)
    if (!entry || entry.npm) continue
    if (!allowed(parse(entry.license))) problems.push(`${pod.name} is under ${entry.license}`)
    const files = read.licenseFiles(path.join(root, 'ios', 'Pods', pod.name))
    const item = { ...entry, id: 'pod:' + pod.name, version: pod.version, platforms: ['ios'] }
    sections.ios.push(
      fixedItem(item, licensed(files, pod.name, entry.license), {
        copyright: holders(entry.copyright ? [entry.copyright] : [], files)
      })
    )
  }

  const families = new Map()
  for (const artifact of read.artifactsOf(sdk || '')) {
    const family = read.familyOf(fixed.android, artifact.group)
    const name = `${artifact.group}:${artifact.artifact} ${artifact.version}`
    if (!family) problems.push(`${name} isn't in fixed.json's android`)
    if (artifact.artifact === 'react-android' && artifact.version !== rn) {
      problems.push(`the Android build is React Native ${artifact.version}, node_modules ${rn}`)
    }
    if (family && !family.npm) families.set(family, [...(families.get(family) || []), name])
  }
  for (const [family, artifacts] of [...families].sort((a, b) =>
    a[0].name < b[0].name ? -1 : 1
  )) {
    const versions = unique(artifacts.map((name) => name.split(' ')[1]))
    const item = {
      ...family,
      id: 'maven:' + family.group,
      version: versions.length === 1 ? versions[0] : '',
      url: family.terms || family.url,
      note: [family.note, artifacts.join(', ') + '.'].filter(Boolean).join(' '),
      platforms: ['android']
    }
    if (family.terms) {
      sections.google.push(fixedItem(item, []))
      continue
    }
    if (!allowed(parse(family.license))) problems.push(`${family.group} is ${family.license}`)
    sections.android.push(fixedItem(item, idsOf(parse(family.license)).map(standard)))
  }

  for (const section of ['code', 'data', 'included']) {
    for (const entry of fixed[section]) {
      const ids = []
      if (entry.text) ids.push(addText(entry.text, entry.name))
      if (entry.local) {
        const file = { name: entry.local, text: readText(path.join(root, entry.local)) }
        if (!file.text) problems.push(`no ${entry.local}`)
        else ids.push(known(file, entry.name, idsOf(parse(entry.license))))
      }
      if (entry.file) {
        const bytes = fs.readFileSync(path.join(root, entry.file))
        if (crypto.createHash('sha256').update(bytes).digest('hex') !== entry.sha256) {
          problems.push(`${entry.file} is not the file fixed.json records`)
        }
      }
      if (!ids.length && entry.license !== 'NONE') ids.push(standard(entry.license))
      sections[section].push(fixedItem({ ...entry, id: 'fixed:' + entry.id }, ids))
      if (entry.crates) cratesOf(entry.id, entry.crates, ['capy-media'], {})
    }
  }

  for (const model of Object.values(require(path.join(root, 'src/ai/models.ts')).MODELS).flat()) {
    if (!models.models.some((entry) => entry.ids.includes(model.id))) {
      problems.push(`src/ai/models.ts offers ${model.id}, which models.json doesn't name`)
    }
  }
  const restrictions = standard(models.restrictions.text.replace(/\.txt$/, ''))
  for (const model of models.models) {
    const own = model.texts.map((file) => standard(file.replace(/\.txt$/, '')))
    sections.models.push({
      id: 'model:' + model.ids[0],
      models: model.ids,
      name: model.name,
      by: model.by,
      license: model.licenseName,
      copyright: model.copyright ? [model.copyright] : [],
      url: model.url,
      builtWith: model.builtWith || '',
      notice: model.notice || '',
      note: model.attribution,
      texts: [...own, restrictions].filter(Boolean)
    })
  }

  return {
    problems,
    notices: {
      app: { name: app.productName, version: app.version, holder: 'Ciranda', sourceAt, tarball },
      sections: SECTIONS.map((id) => ({ id, items: sections[id] })).filter((one) => one.items[0]),
      texts: Object.fromEntries(texts)
    }
  }
}

function autolinked(root, platform) {
  const run = (command) => {
    const args = ['expo-modules-autolinking', command, '--platform', platform, '--json']
    return JSON.parse(execFileSync('npx', args, { cwd: root, encoding: 'utf8' }))
  }
  const dirs = Object.values(run('react-native-config').dependencies).map((dep) => dep.root)
  for (const { projects } of run('resolve').modules) {
    dirs.push(...projects.map((project) => project.sourceDir))
  }
  return unique(dirs.filter((dir) => dir.includes('/node_modules/')).map(read.packageDir))
}

function platformsOf(set) {
  return set.size === 1 ? { platforms: [...set] } : {}
}

function label(set) {
  return [...set].map((one) => (one === 'ios' ? 'iOS' : 'Android')).join(' and ')
}

module.exports = { collect }

if (require.main === module) {
  const { problems, notices } = collect()
  const json = JSON.stringify(notices, null, 2) + '\n'
  const counts = notices.sections.map((section) => `${section.id} ${section.items.length}`)
  if (problems.length) {
    console.error(`Third-party notices, ${problems.length} problem(s):\n  ${problems.join('\n  ')}`)
    process.exitCode = 1
  } else if (process.argv.includes('--check')) {
    if (readText(OUT) === json) console.log('Third-party notices: up to date')
    else {
      console.error(`${path.relative(ROOT, OUT)} isn't what this checkout ships: npm run notices`)
      process.exitCode = 1
    }
  } else {
    fs.writeFileSync(OUT, json)
    const size = Math.round(json.length / 1024)
    const count = Object.keys(notices.texts).length
    console.log(`Third-party notices: ${counts.join(', ')}; ${count} texts, ${size} KB`)
  }
}
