const KEY = /^[0-9a-f]{64}$/

type RoomLike = { secure?: unknown; banned?: boolean }
type MemberLike = { key?: string; me?: boolean; left?: boolean }

export function mayBlockPerson(room: RoomLike, member: MemberLike | null | undefined) {
  if (!member || member.me || room.secure || room.banned) return false
  return typeof member.key === 'string' && KEY.test(member.key)
}

export type Blocked = { key: string; name: string; rooms: { id: string; name: string }[] }

export function blockedOf(contacts: unknown): Blocked[] {
  if (!Array.isArray(contacts)) return []
  return contacts
    .filter(
      (item) => !!item && typeof item === 'object' && item.blocked === true && KEY.test(item.key)
    )
    .map((item) => ({
      key: item.key as string,
      name: typeof item.name === 'string' ? item.name : '',
      rooms: Array.isArray(item.rooms)
        ? item.rooms.filter((room: any) => room && typeof room.name === 'string')
        : []
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key))
}
