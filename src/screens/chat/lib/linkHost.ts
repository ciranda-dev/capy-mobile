// What "Open this link?" says of an address (1.0.12, 16h; the desktop's renderer/js/link-host.js on
// a phone): its host as the browser will ask for it (punycode, so the host shown is the real one),
// what it reads as decoded, and whether it is a lookalike's (written in punycode, or a label mixing
// alphabets). The desktop leans on its URL parser to write the host in punycode; React Native's
// URL doesn't, so the host's labels are encoded here (RFC 3492), and the alphabets are told by
// their Unicode blocks (Hermes has no \p{Script=…}). Pure.

export type LinkInfo = {
  host: string // as the browser asks for it: ASCII, punycode for any other letter
  href: string
  shown: string // the host as it reads
  punycode: boolean
  mixed: boolean
}

const URL_PARTS = /^(https?):\/\/(?:[^@/?#]*@)?(\[[^\]]+\]|[^:/?#]+)(:\d+)?([/?#].*)?$/i

export function describeLink(href: string): LinkInfo | null {
  const match = URL_PARTS.exec(String(href || '').trim())
  if (!match) return null
  const scheme = match[1].toLowerCase()
  const raw = match[2]
  if (!raw) return null
  const labels = raw.toLowerCase().replace(/\.$/, '').split('.')
  const ascii: string[] = []
  const shown: string[] = []
  let punycode = false
  let mixed = false
  for (const label of labels) {
    if (/^xn--/i.test(label)) {
      punycode = true
      const decoded = decodeLabel(label.slice(4))
      ascii.push(label)
      shown.push(decoded ?? label)
      if (decoded !== null && mixesScripts(decoded)) mixed = true
    } else if (/[^\x00-\x7f]/.test(label)) {
      // a label typed in another alphabet: the browser asks for its punycode
      punycode = true
      const encoded = encodeLabel(label)
      if (encoded === null) return null
      ascii.push('xn--' + encoded)
      shown.push(label)
      if (mixesScripts(label)) mixed = true
    } else {
      ascii.push(label)
      shown.push(label)
    }
  }
  const host = ascii.join('.')
  const rest = (match[3] || '') + (match[4] || '/')
  return { host, href: scheme + '://' + host + rest, shown: shown.join('.'), punycode, mixed }
}

// Whether opening it should always ask, whatever "Don't ask again" said: a lookalike's host
export function looksLikeAnother(info: LinkInfo | null) {
  return !!info && (info.punycode || info.mixed)
}

// The alphabets a label's letters come from, by block. Han, Hiragana and Katakana are one
// (Japanese writes them together), as Han and Hangul are (Korean); digits and hyphens belong to none
const SCRIPTS: [string, RegExp][] = [
  ['latin', /[A-Za-zÀ-ɏḀ-ỿ]/],
  ['cyrillic', /[Ѐ-ԯⷠ-ⷿꙀ-ꚟ]/],
  ['greek', /[Ͱ-Ͽἀ-῿]/],
  ['armenian', /[԰-֏]/],
  ['georgian', /[Ⴀ-ჿ]/],
  ['hebrew', /[֐-׿]/],
  ['arabic', /[؀-ۿݐ-ݿࢠ-ࣿ]/],
  ['cherokee', /[Ꭰ-᏿]/],
  ['cjk', /[ᄀ-ᇿ぀-ヿ㐀-䶿一-鿿가-힯]/],
  ['thai', /[฀-๿]/],
  ['devanagari', /[ऀ-ॿ]/]
]

export function mixesScripts(label: string) {
  const seen = new Set<string>()
  for (const char of String(label)) {
    if (/[0-9\-_.]/.test(char)) continue
    const script = SCRIPTS.find(([, test]) => test.test(char))
    seen.add(script ? script[0] : 'other')
    if (seen.size > 1) return true
  }
  return false
}

// ---- RFC 3492, one label

const BASE = 36
const T_MIN = 1
const T_MAX = 26
const SKEW = 38
const DAMP = 700
const INITIAL_BIAS = 72
const INITIAL_N = 128
const MAX_CODE = 0x10ffff

function adapt(delta: number, points: number, first: boolean) {
  delta = first ? Math.floor(delta / DAMP) : delta >> 1
  delta += Math.floor(delta / points)
  let k = 0
  while (delta > ((BASE - T_MIN) * T_MAX) >> 1) {
    delta = Math.floor(delta / (BASE - T_MIN))
    k += BASE
  }
  return k + Math.floor(((BASE - T_MIN + 1) * delta) / (delta + SKEW))
}

function digitOf(code: number) {
  if (code >= 0x30 && code <= 0x39) return code - 22
  if (code >= 0x41 && code <= 0x5a) return code - 0x41
  if (code >= 0x61 && code <= 0x7a) return code - 0x61
  return BASE
}

function charOf(digit: number) {
  return String.fromCharCode(digit < 26 ? digit + 0x61 : digit + 22)
}

export function decodeLabel(input: string): string | null {
  if (typeof input !== 'string' || input.length === 0 || input.length > 63) return null
  const output: number[] = []
  const cut = input.lastIndexOf('-')
  for (let j = 0; j < Math.max(cut, 0); j++) {
    const code = input.charCodeAt(j)
    if (code >= 0x80) return null
    output.push(code)
  }
  let n = INITIAL_N
  let bias = INITIAL_BIAS
  let i = 0
  for (let at = cut > 0 ? cut + 1 : 0; at < input.length;) {
    const old = i
    for (let w = 1, k = BASE; ; k += BASE) {
      if (at >= input.length) return null
      const digit = digitOf(input.charCodeAt(at++))
      if (digit >= BASE) return null
      i += digit * w
      if (i > MAX_CODE * 64) return null
      const threshold = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias
      if (digit < threshold) break
      w *= BASE - threshold
    }
    const points = output.length + 1
    bias = adapt(i - old, points, old === 0)
    n += Math.floor(i / points)
    i %= points
    if (n > MAX_CODE) return null
    output.splice(i++, 0, n)
  }
  try {
    return String.fromCodePoint(...output)
  } catch {
    return null
  }
}

export function encodeLabel(input: string): string | null {
  const codes = [...String(input)].map((char) => char.codePointAt(0) as number)
  let n = INITIAL_N
  let delta = 0
  let bias = INITIAL_BIAS
  let output = codes
    .filter((code) => code < 0x80)
    .map((code) => String.fromCharCode(code))
    .join('')
  const basic = output.length
  let handled = basic
  if (basic > 0) output += '-'
  while (handled < codes.length) {
    let m = MAX_CODE + 1
    for (const code of codes) if (code >= n && code < m) m = code
    if (m > MAX_CODE) return null
    delta += (m - n) * (handled + 1)
    n = m
    for (const code of codes) {
      if (code < n) delta++
      if (code === n) {
        let q = delta
        for (let k = BASE; ; k += BASE) {
          const threshold = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias
          if (q < threshold) break
          output += charOf(threshold + ((q - threshold) % (BASE - threshold)))
          q = Math.floor((q - threshold) / (BASE - threshold))
        }
        output += charOf(q)
        bias = adapt(delta, handled + 1, handled === basic)
        delta = 0
        handled++
      }
    }
    delta++
    n++
  }
  return output.length <= 63 ? output : null
}
