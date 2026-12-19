import { inCode, inCodeAt, codeRanges } from './code'
import type { Member, Room } from '../../../store/rooms'

const MAX_MENTIONS = 20
const SHOWN = 6
const TYPED = /(?:^|\s)@([^\s@]{0,24})$/

export type Picked = { key: string; token: string }

export const nameOfMember = (member: Member) => member.name || member.tag

export function candidates(room: Room | null, value: string, caret: number) {
  if (!room) return null
  const typed = TYPED.exec(value.slice(0, caret))
  if (!typed || inCodeAt(value, caret)) return null
  const query = typed[1].toLowerCase()
  const items = [...room.members.values()]
    .filter((member) => !member.me && !member.left)
    .filter((member) => {
      const name = (member.name || '').toLowerCase()
      return !query || name.includes(query) || String(member.tag || '').startsWith(query)
    })
    .sort((a, b) => {
      const starts = (m: Member) => ((m.name || '').toLowerCase().startsWith(query) ? 0 : 1)
      return (
        starts(a) - starts(b) ||
        Number(!!b.online) - Number(!!a.online) ||
        nameOfMember(a).localeCompare(nameOfMember(b))
      )
    })
    .slice(0, SHOWN)
  if (items.length === 0) return null
  return { start: caret - typed[1].length - 1, items }
}

export function mentionsIn(text: string, picked: Picked[]) {
  const ranges: { key: string; start: number; end: number }[] = []
  const code = codeRanges(text)
  for (const { key, token } of picked) {
    for (let at = text.indexOf(token); at !== -1; at = text.indexOf(token, at + 1)) {
      const end = at + token.length
      const starts = at === 0 || /\s/.test(text[at - 1])
      if (!starts || inCode(code, at, end)) continue
      if (ranges.some((range) => at < range.end && end > range.start)) continue
      ranges.push({ key, start: at, end })
      break
    }
  }
  return ranges.sort((a, b) => a.start - b.start).slice(0, MAX_MENTIONS)
}
