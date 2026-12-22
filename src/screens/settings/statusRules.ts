export type Lasts = 'never' | '30m' | '1h' | 'today' | 'week'

const HOUR = 60 * 60 * 1000
const LEADING_EMOJI =
  /^(\p{Extended_Pictographic}(?:\u{FE0F}|\p{Emoji_Modifier}|\u{200D}\p{Extended_Pictographic}\u{FE0F}?)*)\s*/u

export function clearsAt(kind: Lasts, now = new Date()) {
  if (kind === '30m') return now.getTime() + HOUR / 2
  if (kind === '1h') return now.getTime() + HOUR
  if (kind !== 'today' && kind !== 'week') return 0
  const end = new Date(now)
  if (kind === 'week') end.setDate(end.getDate() + ((7 - end.getDay()) % 7))
  end.setHours(23, 59, 59, 999)
  return end.getTime()
}

export function splitStatus(status: unknown) {
  const text = typeof status === 'string' ? status : ''
  const found = LEADING_EMOJI.exec(text)
  return found ? { emoji: found[1], text: text.slice(found[0].length) } : { emoji: '', text }
}
