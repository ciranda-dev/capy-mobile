// The rules of notifications while Capy is closed or behind other apps (mobile 0.0.4, item 17;
// src/push/index.ts), pure so test/push-rules.test.ts checks them:
// - which push topics this iPhone wants (the worker's, capy-worker push.js, for each room it may be
//   woken by: never a secure one, never a muted one) and what changes at Firebase;
// - the table the Notification Service Extension writes a push's words from: the room's name only
//   when no privacy screen or lock hides it, the words in the app's language, quiet with Do not
//   disturb, the sound as Settings says, and which topics add one to the icon's number;
// - Android's notification for messages that came with Capy in the background, and its channel.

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
  // badge: a push on this topic adds one to the icon's number while Capy is closed (countsOnIcon;
  // NotificationService.swift's Badge, src/lib/badge.ts badgeAfterPush)
  topics: Record<string, { room: string; kind: Kind; badge: boolean; name?: string }>
}

const TOPIC = /^[0-9a-f]{64}$/
export const MAX_TOPICS = 1000 // Firebase takes 2000 per app instance: two per room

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

// The topics to be subscribed to: each room the worker named that is on this phone's list, not
// muted here and not secure, both of its kinds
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

// What changes at Firebase: the topics to add and the ones to drop
export function diffTopics(have: readonly string[], want: Iterable<string>) {
  const wanted = new Set(want)
  const held = new Set(have)
  return {
    add: [...wanted].filter((topic) => !held.has(topic)),
    drop: [...held].filter((topic) => !wanted.has(topic))
  }
}

// Whether a push on a topic of this kind adds one to the icon's number while Capy is closed. The
// icon counts the messages that wait for you (src/lib/badge.ts), so a room's new messages do and a
// call that starts doesn't: a call isn't a message, and the app would take that one back off the
// icon as soon as it opened. The same whatever Do not disturb, the privacy screen or Lock Capy say,
// as the count is with Capy open: the number names nothing, makes no sound and wakes no screen.
// A muted or secure room has no topic, so nothing of it reaches the icon either
export const countsOnIcon = (kind: Kind) => kind === 'message'

// The extension's table. `names` false (the privacy screen, Lock Capy) keeps every room's name off
// the disk too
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

// Android, with Capy behind other apps and Stay connected on: whether a room's new messages make a
// notification. Never with Capy in front, Do not disturb on, the room muted or secure, or nothing
// new since the last one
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

// Android's notifications as Capy stays behind other apps (./background.ts), one per room. When
// Capy leaves the front, what is unread then was already on screen and posts nothing: a room's
// notification comes when a message arrives after that, and says how many are unread. Capy back in
// front takes the ones posted away
export type Posting = Omit<Parameters<typeof postsNotice>[0], 'unread' | 'shown'>

export function createNotices() {
  const counted = new Map<string, number>() // room id -> the unread count already accounted for
  const posted = new Set<string>()
  return {
    leave(rooms: Iterable<{ id: string; unread: number }>) {
      counted.clear()
      for (const room of rooms) counted.set(room.id, room.unread)
    },
    // The notifications to take away
    back() {
      const ids = [...posted]
      posted.clear()
      counted.clear()
      return ids
    },
    // Whether this room's notification is posted, or replaced with its new count, now
    next(room: { id: string; unread: number }, rules: Posting) {
      const before = counted.get(room.id) ?? 0
      if (room.unread < before) counted.set(room.id, room.unread) // read on another device meanwhile
      if (!postsNotice({ ...rules, unread: room.unread, shown: before })) return false
      counted.set(room.id, room.unread)
      posted.add(room.id)
      return true
    }
  }
}

// Android's channel for those notifications (./channel.ts), as expo-notifications takes it: one that
// allows the launcher's badge (0.0.4's didn't, and Android never changes that once a channel
// exists), and the first time, what the person set for 0.0.4's channel, read back from Android:
// its importance (off stays off, quieter stays quieter), no sound if it had none (a custom sound
// can't be carried: the default one) and its vibration. Not what it shows on the lock screen:
// Android keeps that for itself ("Only modifiable by the system and notification ranker"). The
// importance is expo-notifications' AndroidImportance. The phone's default sound is no `sound` at
// all: expo-notifications reads a string there as a sound file of the app's own (and logs an error
// for 'default', which 0.0.4 passed, before falling back to the default sound)
export type ChannelBefore = {
  importance: number
  sound: string | null
  enableVibrate: boolean
  vibrationPattern: number[] | null
} | null

const NONE = 2 // AndroidImportance.NONE: the person turned the channel off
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

// Its words: the room's name unless names are hidden, and only how many messages came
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
