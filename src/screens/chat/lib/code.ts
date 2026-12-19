export const LANG = /^[A-Za-z0-9_+#.-]{1,32}$/
const TICK = 96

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
  body = body.replace(/\n[ \t]*$/, '')
  if (body === '' && lang) {
    body = lang
    lang = ''
  }
  if (body.trim() === '') return null
  return { type: 'block' as const, text: body, lang }
}

function textPart(text: string, start: number, end: number): CodePart {
  return { type: 'text', start, end, text: text.slice(start, end) }
}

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

export function codeRanges(text: unknown): [number, number][] {
  return codeParts(text)
    .filter((part) => part.type !== 'text')
    .map((part) => [part.start, part.end])
}

export function inCode(ranges: [number, number][], start: number, end: number) {
  return ranges.some(([from, to]) => start < to && from < end)
}

export function plainText(text: string, map = (same: string) => same) {
  return codeParts(text)
    .map((part) => (part.type === 'text' ? map(part.text) : part.text))
    .join('')
}

const FENCE = /`{3,}/g

function lineStartOf(value: string, at: number) {
  return value.lastIndexOf('\n', at - 1) + 1
}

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

export function inCodeAt(value: string, caret: number) {
  if (inOpenBlock(value, caret)) return true
  return codeParts(value).some(
    (part) => part.type !== 'text' && part.start < caret && caret < part.end
  )
}
