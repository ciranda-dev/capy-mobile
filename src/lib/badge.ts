export type BadgeRoom = {
  listed: boolean
  secure: boolean
  muted: boolean
  unread: number
  mentions: number
}

export const MAX_BADGE = 999

export function countOf(room: BadgeRoom) {
  if (!room.listed || room.secure) return 0
  return room.muted ? Math.max(0, room.mentions) : Math.max(0, room.unread)
}

export function badgeCount(rooms: Iterable<BadgeRoom>) {
  let total = 0
  for (const room of rooms) total += countOf(room)
  return Math.min(total, MAX_BADGE)
}

export type Notice = {
  id: string
  own: number
  number: number
  fresh: boolean
}

export type Carry = {
  numbers: Map<string, number>
  again: string[]
  gone: string[]
}

export function carry(total: number, notices: readonly Notice[]): Carry {
  const kept = notices.filter((notice) => notice.own > 0)
  const gone = notices.filter((notice) => notice.own <= 0).map((notice) => notice.id)
  let rest = Math.max(0, Math.min(total, MAX_BADGE))
  for (const notice of kept) rest -= notice.own
  rest = Math.max(0, rest)
  const holder =
    kept.find((notice) => !notice.fresh && notice.number > notice.own) ??
    kept.filter((notice) => notice.fresh).pop() ??
    kept[kept.length - 1]
  const numbers = new Map<string, number>()
  const again: string[] = []
  for (const notice of kept) {
    const number = notice.own + (notice === holder ? rest : 0)
    numbers.set(notice.id, number)
    if (!notice.fresh && number !== notice.number) again.push(notice.id)
  }
  return { numbers, again, gone }
}

export function badgeAfterPush(stored: number | null, counts: boolean): number | null {
  if (!counts || stored === null || !Number.isInteger(stored) || stored < 0) return null
  return Math.min(stored + 1, MAX_BADGE)
}
