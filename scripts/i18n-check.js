const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const SRC = path.join(ROOT, 'src')
const DICTIONARIES = path.join(SRC, 'i18n')
const LANGUAGES = fs.readdirSync(DICTIONARIES).map((name) => path.basename(name, '.js'))

const load = (file) => {
  const source = fs
    .readFileSync(file, 'utf8')
    .replace(/ as Record<[^>]*>/g, '')
    .replace('export default', 'return')
  return new Function(source)() // eslint-disable-line no-new-func
}

const files = []
const areas = []
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name)
    if (fs.statSync(file).isDirectory()) walk(file)
    else if (name === 'strings.ts') areas.push(file)
    else if (/\.(ts|tsx)$/.test(name) && path.dirname(file) !== DICTIONARIES) files.push(file)
  }
}
walk(SRC)

const words = {}
for (const code of LANGUAGES) {
  words[code] = Object.assign(
    {},
    ...areas.map((file) => load(file)[code] || {}),
    load(path.join(DICTIONARIES, code + '.js'))
  )
}

const CALL = /\bt\(\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")/g
const PROP = /\b(?:said|show|eyebrow|title|text)=(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")/g
const PICK = /\bt\(\s*(?!['"`])[^()?]*?\?\s*'((?:[^'\\\n]|\\.)*)'\s*:\s*'((?:[^'\\\n]|\\.)*)'/g
const unescape = (text) => text.replace(/\\(.)/g, (all, char) => (char === 'n' ? '\n' : char))
const holes = (text) =>
  [...text.matchAll(/\{(\w+)\}/g)]
    .map((m) => m[1])
    .sort()
    .join(',')

let problems = 0
const missing = {}
for (const file of files) {
  const code = fs.readFileSync(file, 'utf8')
  const found = []
  for (const match of code.matchAll(CALL)) found.push([match.index, match[1] ?? match[2]])
  for (const match of code.matchAll(PROP)) found.push([match.index, match[1] ?? match[2]])
  for (const match of code.matchAll(PICK)) {
    found.push([match.index, match[1]], [match.index, match[2]])
  }
  for (const [at, text] of found) {
    const line = code.slice(code.lastIndexOf('\n', at) + 1, at)
    if (line.trimStart().startsWith('//') || line.includes('// ')) continue
    const key = unescape(text)
    if (!key || (/^[a-z][\w.-]*$/.test(key) === true && !key.includes(' '))) continue
    for (const code of LANGUAGES) {
      const entry = words[code][key]
      if (entry === undefined) {
        ;(missing[code] ??= new Map()).set(key, path.relative(ROOT, file))
        continue
      }
      const forms = Array.isArray(entry) ? entry.slice(3) : [entry]
      for (const form of forms) {
        if (holes(form) !== holes(key)) {
          console.log(`placeholders differ (${code}): ${key} → ${form}`)
          problems++
        }
      }
    }
  }
}
for (const code of LANGUAGES) {
  for (const [key, file] of missing[code] ?? []) {
    console.log(`missing (${code}) in ${file}: ${key}`)
    problems++
  }
}
if (problems) {
  console.log(`${problems} problem(s)`)
  process.exit(1)
}
console.log('i18n: every key found is in every language')
