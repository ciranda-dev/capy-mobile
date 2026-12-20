const fs = require('fs')
const path = require('path')

const ALLOWED = new Set([
  'Apache-2.0',
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'Unlicense',
  'CC0-1.0',
  'BlueOak-1.0.0',
  'Zlib',
  'Python-2.0',
  'OFL-1.1',
  'BSL-1.0'
])
const FORBIDDEN = /^(GPL|AGPL|SSPL|BUSL|UNLICENSED|SEE LICENSE)/i
const HOSTS = { 'ios-arm64': 'ios', 'android-arm64': 'android' }

function parse(expression) {
  const tokens = String(expression)
    .replace(/\//g, ' OR ')
    .replace(/([()])/g, ' $1 ')
    .split(/\s+/)
    .filter(Boolean)
  let at = 0
  let bad = false
  const word = (name) => tokens[at] && tokens[at].toUpperCase() === name
  const or = () => {
    const left = and()
    if (!word('OR')) return left
    at++
    return { or: [left, or()] }
  }
  const and = () => {
    const left = one()
    if (!word('AND')) return left
    at++
    return { and: [left, and()] }
  }
  const one = () => {
    if (tokens[at] === '(') {
      at++
      const inner = or()
      at++
      return inner
    }
    let id = tokens[at++] || ''
    if (word('WITH')) {
      id += ' WITH ' + tokens[at + 1]
      at += 2
    }
    if (/^$|^[()]$|^(AND|OR|WITH)$|undefined$/i.test(id)) bad = true
    return { id }
  }
  const tree = or()
  return bad || at !== tokens.length ? { id: '' } : tree
}

function idsOf(node) {
  if (node.id !== undefined) return node.id.split(' WITH ')
  return (node.or || node.and).flatMap(idsOf)
}

function allowed(node, also = () => false) {
  if (node.id !== undefined) {
    const id = node.id.split(' WITH ')[0]
    return ALLOWED.has(id) || also(id)
  }
  if (node.or) return node.or.some((one) => allowed(one, also))
  return node.and.every((one) => allowed(one, also))
}

function elect(node) {
  if (node.id !== undefined) return node.id
  if (node.or) return elect(node.or.find((one) => allowed(one)) || node.or[0])
  return node.and.map(elect).join(' AND ')
}

function licenseOf(pkg) {
  const one = (entry) => (typeof entry === 'string' ? entry : entry?.type)
  if (pkg.license) return one(pkg.license) || ''
  if (Array.isArray(pkg.licenses)) return pkg.licenses.map(one).filter(Boolean).join(' OR ')
  return ''
}

function packagesOfMap(map, root) {
  // Expo SDK 58 writes an indexed source map, one section per module
  const sources = map.sections
    ? map.sections.flatMap((section) => section.map.sources)
    : map.sources
  const dirs = sources
    .map((source) => /^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(source)?.[1])
    .filter(Boolean)
  return unique(dirs).map((dir) => path.join(root, dir))
}

function bundleOf(text) {
  const from = path.dirname(require.resolve('bare-pack/package'))
  const Bundle = require(require.resolve('bare-bundle', { paths: [from] }))
  const bundle = Bundle.from(JSON.parse(text.slice(text.indexOf('"'), text.lastIndexOf('"') + 1)))
  const files = new Map([...bundle.keys()].map((key) => [key, bundle.read(key)]))
  const packages = [...files.keys()]
    .filter((key) => /\/node_modules\/(@[^/]+\/)?[^/]+\/package\.json$/.test(key))
    .map((key) => ({ key: path.posix.dirname(key), pkg: JSON.parse(files.get(key)) }))
  return { files, packages }
}

// Expo's precompiled pods carry the Swift packages that spm.config.json names inside them
function spmPackagesOf(dir, pod) {
  const product = readJSON(path.join(dir, 'spm.config.json'))?.products?.find(
    (one) => one.podName === pod
  )
  return (product?.spmPackages || []).map(({ productName, version }) => ({
    name: productName,
    version: version.exact || version.revision?.slice(0, 7) || ''
  }))
}

function podsOf(text) {
  const pods = new Map()
  const list = text.split('\nDEPENDENCIES:')[0]
  for (const [, name, version] of list.matchAll(/^ {2}- "?([^ "/]+)[^ "]* \(([^)]+)\)/gm)) {
    if (!pods.has(name)) pods.set(name, { name, version })
  }
  let pod = null
  for (const line of (text.split('\nEXTERNAL SOURCES:')[1] || '').split('\n\n')[0].split('\n')) {
    const name = /^ {2}(\S+):$/.exec(line)?.[1]
    const at = /^ {4}:(?:path|podspec): "?([^"]+)"?$/.exec(line)?.[1]
    if (name) pod = pods.get(name)
    else if (at && pod) pod.path = at
  }
  return [...pods.values()]
}

function swiftPackageOf(text, identity) {
  return JSON.parse(text).pins?.find((pin) => pin.identity === identity)?.state?.version || null
}

function artifactsOf(text) {
  const blocks = text.matchAll(/groupId: "([^"]+)"\s+artifactId: "([^"]+)"\s+version: "([^"]+)"/g)
  return [...blocks].map(([, group, artifact, version]) => ({ group, artifact, version }))
}

function familyOf(families, group) {
  return families
    .filter((one) => group === one.group || group.startsWith(one.group + '.'))
    .sort((a, b) => b.group.length - a.group.length)[0]
}

function packageDir(at) {
  return at.replace(/(.*\/node_modules\/(@[^/]+\/)?[^/]+).*$/, '$1')
}

function hostsOf(dir) {
  const hosts = readdir(path.join(dir, 'prebuilds'))
    .map((host) => HOSTS[host])
    .filter(Boolean)
  return hosts.length ? unique(hosts) : null
}

function isNative(dir) {
  if (hostsOf(dir)) return true
  const stack = [path.join(dir, 'ios'), path.join(dir, 'android')]
  while (stack.length) {
    const at = stack.pop()
    for (const entry of readdirEntries(at)) {
      const file = path.join(at, entry.name)
      // the app's own Gradle and CMake builds write each library's output into its android/build and android/.cxx
      if (entry.isDirectory()) {
        if (entry.name !== 'build' && entry.name !== '.cxx') stack.push(file)
      } else if (entry.name.endsWith('.aar')) return true
      else if (/\.(so|dylib|a)$|^[^.]+$/.test(entry.name) && isBinary(head(file))) return true
    }
  }
  return false
}

function head(file) {
  const fd = fs.openSync(file, 'r')
  try {
    const bytes = Buffer.alloc(4)
    return bytes.subarray(0, fs.readSync(fd, bytes, 0, 4, 0))
  } finally {
    fs.closeSync(fd)
  }
}

function isBinary(bytes) {
  const magic = [
    0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe, 0x7f454c46, 0x0061736d, 0x213c6172
  ]
  return bytes.length >= 4 && magic.includes(bytes.readUInt32BE(0))
}

function bodyOf(text) {
  const holder = (line) =>
    /^(copyright\s+(\(c\)|©|\d|\[|<)|\(c\)\s*\d|©)/i.test(line) || /^Copyright\s+[A-Z]/.test(line)
  return String(text)
    .split('\n')
    .map((line) => line.trim().replace(/^[#*/;\s-]+/, ''))
    .filter((line) => !holder(line))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function licenseFiles(dir) {
  return readdirEntries(dir)
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => /^(licen[cs]e|copying|notice|unlicense)([-._].*)?$/i.test(name))
    .sort()
    .map((name) => ({ name, text: readText(path.join(dir, name)) }))
    .filter((file) => file.text.trim())
}

function copyrightLines(text) {
  return String(text)
    .split('\n')
    .map((line) => line.trim().replace(/^[#*/;\s-]+/, ''))
    .filter((line) => line.length < 200 && isCopyright(line))
}

function isCopyright(line) {
  if (/Free Software Foundation|\[yyyy\]|\[name of copyright owner\]|<year>/i.test(line)) {
    return false
  }
  if (/^(\(c\)|©)\s*\d{4}/i.test(line)) return true
  const rest = /^copyright\b\s*(.*)$/i.exec(line)?.[1]
  if (rest === undefined) return false
  if (/^(\(c\)|©|\d{4})/i.test(rest)) return true
  const words = /^(and|notice|holders?|owner|license|law|statement|protection|treaty|the)\b/i
  return /^[A-Z]/.test(rest) && !words.test(rest)
}

function authorOf(pkg) {
  const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name
  return String(author || '')
    .replace(/\s*[<(].*$/, '')
    .trim()
}

function repositoryOf(pkg, hosts) {
  let url = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url || ''
  if (!url && typeof pkg.homepage === 'string') url = pkg.homepage
  const short = /^(github|gitlab|bitbucket):(.+)$/.exec(url) || /^()([\w-]+\/[\w.-]+)$/.exec(url)
  if (short) url = hosts[short[1] || 'github'] + short[2]
  return url
    .replace(/^git\+/, '')
    .replace(/^git:(?=\/\/)/, 'https:')
    .replace(/^ssh:\/\/git@/, 'https://')
    .replace(/^git@([^:]+):/, (all, host) => 'https://' + host + '/')
    .replace(/\.git$/, '')
    .replace(/#.*$/, '')
}

function addonOf(addons, name) {
  const wild = Object.keys(addons).find(
    (key) => key.endsWith('*') && name.startsWith(key.slice(0, -1))
  )
  return addons[name] || addons[wild] || null
}

function unique(list) {
  return [...new Set(list)]
}

function readJSON(file) {
  const text = readText(file)
  return text ? JSON.parse(text) : null
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

function readdir(dir) {
  try {
    return fs.readdirSync(dir)
  } catch {
    return []
  }
}

function readdirEntries(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

module.exports = {
  FORBIDDEN,
  parse,
  idsOf,
  allowed,
  elect,
  licenseOf,
  packagesOfMap,
  bundleOf,
  podsOf,
  swiftPackageOf,
  spmPackagesOf,
  artifactsOf,
  familyOf,
  packageDir,
  hostsOf,
  isNative,
  isBinary,
  bodyOf,
  licenseFiles,
  copyrightLines,
  authorOf,
  repositoryOf,
  addonOf,
  unique,
  readJSON,
  readText
}
