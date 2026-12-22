import { t } from '../i18n'
import { pollOf } from '../lib/polls'
import { isHuddle } from '../screens/call/lib/ringRules'
import * as settings from './settings'
import { lastReadOf } from './roomPrefs'
import {
  inMainChat,
  isBlocked,
  isLine,
  listedRooms,
  nameOf,
  useRevision,
  type Message,
  type Room
} from './rooms'

export function useListedRooms(held = false) {
  useRevision(held)
  return roomOrder(listedRooms())
}

function activityOf(room: Room) {
  return Math.max(lastMessage(room)?.at || 0, room.joined || room.at || 0)
}

export function roomOrder(list: Room[]) {
  const pinned: string[] = settings.get('pinnedRooms') || []
  const rank = (room: Room) => {
    const at = pinned.indexOf(room.id)
    return at === -1 ? pinned.length : at
  }
  const number = (value: unknown) => (Number.isFinite(value) ? (value as number) : 0)
  const idOf = (room: Room) => (typeof room.id === 'string' ? room.id : '')
  const activity = new Map(list.map((room) => [room.id, number(activityOf(room))]))
  return [...list].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      activity.get(b.id)! - activity.get(a.id)! ||
      number(b.at) - number(a.at) ||
      (idOf(a) < idOf(b) ? -1 : idOf(a) > idOf(b) ? 1 : 0)
  )
}

export function unreadCount(room: Room) {
  const lastRead = lastReadOf(room)
  let count = 0
  for (let i = room.history.length - 1; i >= 0; i--) {
    const message = room.history[i]
    if (message.id <= lastRead) break
    if (!message.mine && !isLine(message) && !isBlocked(room, message) && inMainChat(message)) {
      count++
    }
  }
  return count
}

export function unreadMentions(room: Room) {
  const lastRead = lastReadOf(room)
  let count = 0
  for (let i = room.history.length - 1; i >= 0; i--) {
    const message = room.history[i]
    if (message.id <= lastRead) break
    if (message.mentionsMe) count++
  }
  return count
}

export function lastMessage(room: Room) {
  for (let i = room.history.length - 1; i >= 0; i--) {
    const message = room.history[i]
    if (!isBlocked(room, message) && !(message.joined && message.mine)) return message
  }
  return null
}

const PHOTO = /^image\/(png|jpeg|gif|webp|avif|bmp)$/
const VIDEO = /^video\//
const AUDIO = /^audio\//
const GIF = 'image/gif'
const CAPY_TOKEN = /:capy-([a-z0-9]+(?:-[a-z0-9]+)*):/g

function plainText(text: string) {
  return text
    .replace(/```[^\n`]*\n?([\s\S]*?)```/g, (_all, inner) => inner.replace(/\n$/, ''))
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(CAPY_TOKEN, (_all, id: string) => '[' + capyName(id) + ']')
}

function capyName(id: string) {
  return id
    .split('-')
    .map((part, i) => (i === 0 ? part.charAt(0).toUpperCase() + part.slice(1) : part))
    .join(' ')
}

export function textOf(message: Message) {
  if (message.deleted) return t('Message deleted')
  if (message.left) return t('left the room')
  if (message.renamed !== undefined) {
    return t('renamed the room to {room}', { room: message.renamed })
  }
  if (message.pictured === 'removed') return t('removed the room’s picture')
  if (message.pictured !== undefined) return t('changed the room’s picture')
  if (message.locked) return t('New message')
  const poll = pollOf(message)
  if (poll) return t('Poll · {question}', { question: poll.question })
  if (message.proposal && typeof message.text === 'string') {
    const title = /^Proposed times for “([\s\S]*)”$/.exec(message.text)?.[1]
    if (title !== undefined) return t('Proposed times for “{title}”', { title })
  }
  if (message.sticker) return 'Sticker · ' + message.text
  const text = plainText(typeof message.text === 'string' ? message.text : '')
  const files: any[] = Array.isArray(message.files) ? message.files : []
  if (message.clip || message.voice) {
    const what = message.voice ? t('Voice message') : t('Video message')
    return text ? what + ' · ' + text : what
  }
  if (!files.length) return text
  const gifs = files.filter((file) => file?.type === GIF).length
  if (gifs === files.length) {
    const what = gifs === 1 ? '🎞️ GIF' : `🎞️ ${gifs} GIFs`
    return text ? what + ' · ' + text : what
  }
  const photos = files.filter((file) => PHOTO.test(file?.type)).length
  const videos = files.filter((file) => VIDEO.test(file?.type)).length
  const what =
    photos === files.length
      ? photos === 1
        ? t('📷 Photo')
        : t('📷 {count} photos', { count: photos })
      : videos === files.length
        ? videos === 1
          ? t('🎬 Video')
          : t('🎬 {count} videos', { count: videos })
        : files.length === 1
          ? (AUDIO.test(files[0]?.type) ? '🎵 ' : '📎 ') + files[0]?.name
          : t('📎 {count} files', { count: files.length })
  return text ? what + ' · ' + text : what
}

export function noticeOf(room: Room, message: Message) {
  const name = nameOf(room, message.from)
  if (message.joined) return t('{name} joined the room', { name })
  if (message.left) return t('{name} left the room', { name })
  if (message.removed && message.mine) return t('You were removed from the room')
  if (message.removed) return t('{name} was removed from the room', { name })
  return null
}

export function previewOf(room: Room): { text: string; kind: 'call' | 'typing' | 'message' } {
  if (room.call.length > 0) {
    const names = room.call.map((person) =>
      person.me || person.mine ? t('you') : nameOf(room, person.key)
    )
    const text = isHuddle(room.call)
      ? t('In the huddle: {names}', { names: names.join(', ') })
      : t('In the call: {names}', { names: names.join(', ') })
    return { text, kind: 'call' }
  }
  if (room.typing.length > 0) {
    const names = room.typing.map((key) => nameOf(room, key))
    return {
      text:
        names.length === 1
          ? t('{name} is typing…', { name: names[0] })
          : t('{count} people are typing…', { count: names.length }),
      kind: 'typing'
    }
  }
  const message = lastMessage(room)
  if (!message) {
    if (room.refused) return { text: t('Didn’t let this device in'), kind: 'message' }
    return {
      text: !room.syncing
        ? t('No messages yet')
        : room.waiting
          ? t('Waiting for a member to let this device in…')
          : room.here
            ? t('Opening…')
            : t('Coming over from your other devices…'),
      kind: 'message'
    }
  }
  const notice = noticeOf(room, message)
  if (notice) return { text: notice, kind: 'message' }
  const text = textOf(message)
  if (message.mine) return { text: t('you: {text}', { text }), kind: 'message' }
  if (isLine(message)) {
    return { text: nameOf(room, message.from) + ' ' + text, kind: 'message' }
  }
  const member = room.members.get(message.from)
  return { text: member?.name ? member.name + ': ' + text : text, kind: 'message' }
}
