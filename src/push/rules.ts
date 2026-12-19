export type Kind = 'message' | 'ring'
export type Topics = { roomId: string; message: string; ring: string }
export type RoomFacts = { name: string | null; muted: boolean; secure: boolean }
export type Wanted = Map<string, { room: string; kind: Kind }>
export type Words = { capy: string; message: string; ring: string }
export type Table = {
  v: 1
  quiet: boolean
  sound: boolean
  names: boolean
  words: Words
  topics: Record<string, { room: string; kind: Kind; badge: boolean; name?: string }>
}

const TOPIC = /^[0-9a-f]{64}$/
export const MAX_TOPICS = 1000 // Firebase takes 2000 topics per app instance: two per room

export function isTopics(value: unknown): value is Topics {
  const item = value as Topics
  return (
    !!item &&
    typeof item.roomId === 'string' &&
    item.roomId.length > 0 &&
    TOPIC.test(item.message) &&
    TOPIC.test(item.ring)
  )
}

export function wantedTopics(topics: unknown, rooms: Map<string, RoomFacts>): Wanted {
  const out: Wanted = new Map()
  if (!Array.isArray(topics)) return out
  for (const item of topics) {
    if (!isTopics(item) || out.size >= MAX_TOPICS) continue
    const room = rooms.get(item.roomId)
    if (!room || room.name === null || room.muted || room.secure) continue
    out.set(item.message, { room: item.roomId, kind: 'message' })
    out.set(item.ring, { room: item.roomId, kind: 'ring' })
  }
  return out
}

export function diffTopics(have: readonly string[], want: Iterable<string>) {
  const wanted = new Set(want)
  const held = new Set(have)
  return {
    add: [...wanted].filter((topic) => !held.has(topic)),
    drop: [...held].filter((topic) => !wanted.has(topic))
  }
}

export const countsOnIcon = (kind: Kind) => kind === 'message'

export function tableOf({
  wanted,
  rooms,
  names,
  quiet,
  sound,
  words
}: {
  wanted: Wanted
  rooms: Map<string, RoomFacts>
  names: boolean
  quiet: boolean
  sound: boolean
  words: Words
}): Table {
  const topics: Table['topics'] = {}
  for (const [topic, { room, kind }] of wanted) {
    const name = names ? rooms.get(room)?.name : null
    const badge = countsOnIcon(kind)
    topics[topic] = name ? { room, kind, badge, name } : { room, kind, badge }
  }
  return { v: 1, quiet, sound, names, words, topics }
}

export function postsNotice({
  active,
  staying,
  dnd,
  room,
  unread,
  shown
}: {
  active: boolean
  staying: boolean
  dnd: boolean
  room: RoomFacts
  unread: number
  shown: number
}) {
  if (active || !staying || dnd) return false
  if (room.name === null || room.muted || room.secure) return false
  return unread > shown
}

export type Posting = Omit<Parameters<typeof postsNotice>[0], 'unread' | 'shown'>

export function createNotices() {
  const counted = new Map<string, number>()
  const posted = new Set<string>()
  return {
    leave(rooms: Iterable<{ id: string; unread: number }>) {
      counted.clear()
      for (const room of rooms) counted.set(room.id, room.unread)
    },
    back() {
      const ids = [...posted]
      posted.clear()
      counted.clear()
      return ids
    },
    next(room: { id: string; unread: number }, rules: Posting) {
      const before = counted.get(room.id) ?? 0
      if (room.unread < before) counted.set(room.id, room.unread)
      if (!postsNotice({ ...rules, unread: room.unread, shown: before })) return false
      counted.set(room.id, room.unread)
      posted.add(room.id)
      return true
    }
  }
}

export type ChannelBefore = {
  importance: number
  sound: string | null
  enableVibrate: boolean
  vibrationPattern: number[] | null
} | null

const NONE = 2
const DEFAULT = 5
const MAX = 7

export function messagesChannelOf(before: ChannelBefore, name: string) {
  const channel: {
    name: string
    importance: number
    sound?: null
    showBadge: true
    enableVibrate?: boolean
    vibrationPattern?: number[]
  } = { name, importance: DEFAULT, showBadge: true }
  if (!before) return channel
  if (before.sound === null) channel.sound = null
  if (before.importance >= NONE && before.importance <= MAX) channel.importance = before.importance
  channel.enableVibrate = before.enableVibrate === true
  if (Array.isArray(before.vibrationPattern) && before.vibrationPattern.length > 0) {
    channel.vibrationPattern = before.vibrationPattern
  }
  return channel
}

export function noticeOf({
  room,
  unread,
  names,
  capy,
  count
}: {
  room: RoomFacts
  unread: number
  names: boolean
  capy: string
  count: (n: number) => string
}) {
  return { title: (names && room.name) || capy, body: count(unread) }
}
