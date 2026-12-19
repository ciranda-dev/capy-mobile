// Blocks on the phone (0.0.4, NEXT-ROUND-MOBILE-0.0.4 D1/D2: as Keet has them, for the stores' rules
// on what people write to each other): who may be blocked from their card, and the people blocked,
// from what the worker says. The worker decides it again (set-contact); these only keep a screen
// from offering what it would refuse. No React Native here, so the unit tests run it under Node.

const KEY = /^[0-9a-f]{64}$/

type RoomLike = { secure?: unknown; banned?: boolean }
type MemberLike = { key?: string; me?: boolean; left?: boolean }

// Whether a person may be blocked from their card: someone else, in an open room
export function mayBlockPerson(room: RoomLike, member: MemberLike | null | undefined) {
  if (!member || member.me || room.secure || room.banned) return false
  return typeof member.key === 'string' && KEY.test(member.key)
}

// The people this account blocked, from the worker's contacts, by name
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
