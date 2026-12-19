// Code in messages (15.5), as the desktop's renderer/js/code.js reads it: inline code between
// single backticks and blocks between triple ones, the language named after the opening fence. A
// message stays its plain text; this is how a bubble reads it. A run of backticks opens and the
// next run of exactly as many closes; three or more make a block (which may span lines), one or
// two inline code (which may not). A block's first line is its language when it is one word, and
// one line break before the closing fence isn't part of it. Anything that doesn't close stays text.

export const LANG = /^[A-Za-z0-9_+#.-]{1,32}$/
const TICK = 96 // `

export type CodePart = {
  type: 'text' | 'code' | 'block'
  start: number
  end: number
  text: string
  lang?: string
}

type Run = { start: number; size: number; next: number }

function runsOf(text: string) {
  const runs: Run[] = []
  for (let i = 0; i < text.length;) {
    if (text.charCodeAt(i) !== TICK) {
      i++
      continue
    }
    let j = i + 1
    while (j < text.length && text.charCodeAt(j) === TICK) j++
    runs.push({ start: i, size: j - i, next: -1 })
    i = j
  }
  const after = new Map<number, number>()
  for (let k = runs.length - 1; k >= 0; k--) {
    const next = after.get(runs[k].size)
    if (next !== undefined) runs[k].next = next
    after.set(runs[k].size, k)
  }
  return runs
}

function inlineOf(inner: string) {
  if (inner.includes('\n') || inner.trim() === '') return null
  const padded = inner[0] === ' ' && inner[inner.length - 1] === ' '
  return { type: 'code' as const, text: padded ? inner.slice(1, -1) : inner }
}

function blockOf(inner: string) {
  let lang = ''
  let body = inner
  const nl = inner.indexOf('\n')
  if (nl !== -1) {
    const first = inner.slice(0, nl).trim()
    if (first === '' || LANG.test(first)) {
      lang = first
      body = inner.slice(nl + 1)
    }
  }
  body = body.replace(/\n[ \t]*$/, '') // the line the closing fence is on
  if (body === '' && lang) {
    body = lang // "```return\n```": the word is the code
    lang = ''
  }
  if (body.trim() === '') return null
  return { type: 'block' as const, text: body, lang }
}

function textPart(text: string, start: number, end: number): CodePart {
  return { type: 'text', start, end, text: text.slice(start, end) }
}

// A text as its parts, in order (start and end are where the part is, fences included; `text` is
// what it shows)
export function codeParts(text: unknown): CodePart[] {
  if (typeof text !== 'string' || text === '') return []
  const parts: CodePart[] = []
  const runs = text.includes('`') ? runsOf(text) : []
  let at = 0
  for (let k = 0; k < runs.length;) {
    const open = runs[k]
    if (open.next === -1) {
      k++
      continue
    }
    const close = runs[open.next]
    const inner = text.slice(open.start + open.size, close.start)
    const part = open.size >= 3 ? blockOf(inner) : inlineOf(inner)
    if (!part) {
      k++
      continue
    }
    if (open.start > at) parts.push(textPart(text, at, open.start))
    const end = close.start + close.size
    parts.push({ ...part, start: open.start, end })
    at = end
    k = open.next + 1
  }
  if (at < text.length) parts.push(textPart(text, at, text.length))
  return parts
}

// Where a text's code is: [[start, end]], fences included
export function codeRanges(text: unknown): [number, number][] {
  return codeParts(text)
    .filter((part) => part.type !== 'text')
    .map((part) => [part.start, part.end])
}

// Whether [start, end) touches any of the ranges
export function inCode(ranges: [number, number][], start: number, end: number) {
  return ranges.some(([from, to]) => start < to && from < end)
}

// A text where nothing is drawn (a quote, the reply bar): code as what it says
export function plainText(text: string, map = (same: string) => same) {
  return codeParts(text)
    .map((part) => (part.type === 'text' ? map(part.text) : part.text))
    .join('')
}

const FENCE = /`{3,}/g

function lineStartOf(value: string, at: number) {
  return value.lastIndexOf('\n', at - 1) + 1
}

// Whether the caret is in a code block: after a fence that opens a line and isn't closed before it
export function inOpenBlock(value: string, caret: number) {
  if (typeof value !== 'string' || !Number.isInteger(caret)) return false
  const before = value.slice(0, caret)
  if (!before.includes('```')) return false
  let open = 0
  for (const part of codeParts(before)) {
    if (part.type !== 'text') continue
    for (const match of part.text.matchAll(FENCE)) {
      const at = part.start + (match.index ?? 0)
      if (before.slice(lineStartOf(before, at), at).trim() === '') open++
    }
  }
  return open % 2 === 1
}

// Whether the caret is in code of any kind (no mention list opens there)
export function inCodeAt(value: string, caret: number) {
  if (inOpenBlock(value, caret)) return true
  return codeParts(value).some(
    (part) => part.type !== 'text' && part.start < caret && caret < part.end
  )
}
