import * as bus from '../worker/bus'
import * as settings from './settings'
import { getMe } from './me'
import type { Room, Thread } from './rooms'

export function isMuted(room: Room) {
  return (settings.get('mutedRooms') || []).includes(room.id)
}

export function setMuted(room: Room, muted: boolean) {
  const list = (settings.get('mutedRooms') || []).filter((id: string) => id !== room.id)
  if (muted) list.push(room.id)
  settings.set('mutedRooms', list)
  ask(room.id, 'muted', muted)
  bus.send({ type: 'set-room-muted', roomId: room.id, muted })
}

export function isPinnedRoom(room: Room) {
  return (settings.get('pinnedRooms') || []).includes(room.id)
}

export function setPinnedRoom(room: Room, pinned: boolean) {
  const list = (settings.get('pinnedRooms') || []).filter((id: string) => id !== room.id)
  if (pinned) list.unshift(room.id)
  settings.set('pinnedRooms', list)
  ask(room.id, 'pinned', pinned)
  bus.send({ type: 'set-room-pinned', roomId: room.id, pinned })
}

const ASKED_FOR = 10000
const asked = new Map<string, { value: boolean; until: number }>()

function ask(id: string, name: 'pinned' | 'muted', value: boolean) {
  asked.set(id + '\n' + name, { value, until: performance.now() + ASKED_FOR })
}

export function followAccount(list: unknown) {
  const said = new Map<string, any>()
  for (const item of Array.isArray(list) ? list : []) {
    const prefs = item?.prefs
    if (typeof item?.id === 'string' && prefs && typeof prefs === 'object') said.set(item.id, prefs)
  }
  const word = (id: string, name: 'pinned' | 'muted'): boolean | null => {
    const value = said.get(id)?.[name]
    const key = id + '\n' + name
    const wanted = asked.get(key)
    if (wanted && (wanted.until <= performance.now() || wanted.value === value)) asked.delete(key)
    else if (wanted) return null
    return typeof value === 'boolean' ? value : null
  }
  const number = (value: unknown) => (Number.isFinite(value) ? (value as number) : 0)
  const pinned: string[] = settings.get('pinnedRooms') || []
  const pins = new Map(
    [...new Set([...pinned, ...said.keys()])].map((id) => [id, word(id, 'pinned')])
  )
  const fromList = [...said]
    .filter(([id]) => pins.get(id) === true)
    .sort(([a, p], [b, q]) => number(q.pinnedAt) - number(p.pinnedAt) || (a < b ? -1 : 1))
    .map(([id]) => id)
  const nextPinned = [...pinned.filter((id) => pins.get(id) === null), ...fromList]
  if (nextPinned.join('\n') !== pinned.join('\n')) settings.set('pinnedRooms', nextPinned)

  const muted: string[] = settings.get('mutedRooms') || []
  const mutes = new Map(
    [...new Set([...muted, ...said.keys()])].map((id) => [id, word(id, 'muted')])
  )
  const nextMuted = [...mutes].filter(
    ([id, on]) => on === true || (on === null && muted.includes(id))
  )
  if (nextMuted.length !== muted.length || nextMuted.some(([id]) => !muted.includes(id))) {
    settings.set(
      'mutedRooms',
      nextMuted.map(([id]) => id)
    )
  }

  const read = { ...(settings.get('lastRead') || {}) }
  let moved = false
  for (const [id, prefs] of said) {
    if (typeof prefs.read === 'string' && prefs.read > (read[id] || '')) {
      read[id] = prefs.read
      moved = true
    }
  }
  if (moved) settings.set('lastRead', read)
}

export function forgetPrefs(ids: Set<string>) {
  for (const key of ['lastRead', 'threadRead']) {
    const all = { ...(settings.get(key) || {}) }
    for (const id of ids) delete all[id]
    settings.set(key, all)
  }
  for (const key of ['mutedRooms', 'pinnedRooms']) {
    settings.set(
      key,
      (settings.get(key) || []).filter((id: string) => !ids.has(id))
    )
  }
}

export function forgetRoomPrefsMigrated(key: string) {
  const all = { ...(settings.get('roomPrefsMigrated') || {}) }
  if (!(key in all)) return
  delete all[key]
  settings.set('roomPrefsMigrated', all)
}

let migrating = false

export function migrateRoomPrefs() {
  const me = getMe()
  if (!me?.key || migrating || (settings.get('roomPrefsMigrated') || {})[me.key]) return
  migrating = true
  const off = bus.on((message) => {
    if (message.type !== 'room-prefs-migrated') return
    off()
    migrating = false
    if (message.done !== true) return
    settings.set('roomPrefsMigrated', {
      ...(settings.get('roomPrefsMigrated') || {}),
      [me.key]: true
    })
  })
  bus.send({
    type: 'migrate-room-prefs',
    pinned: settings.get('pinnedRooms') || [],
    muted: settings.get('mutedRooms') || [],
    lastRead: settings.get('lastRead') || {}
  })
}

export function lastReadOf(room: Room): string {
  return (settings.get('lastRead') || {})[room.id] || ''
}

export function setLastRead(room: Room, id: string) {
  const all = { ...(settings.get('lastRead') || {}) }
  if ((all[room.id] || '') >= id) return false
  all[room.id] = id
  settings.set('lastRead', all)
  return true
}

function threadReadOf(room: Room, rootId: string): string {
  const own = ((settings.get('threadRead') || {})[room.id] || {})[rootId]
  return own || (room.readAtOpen !== null ? room.readAtOpen : lastReadOf(room))
}

export function setThreadRead(room: Room, rootId: string, id: string) {
  if (threadReadOf(room, rootId) >= id) return false
  const all = { ...(settings.get('threadRead') || {}) }
  const mine = { ...(all[room.id] || {}) }
  mine[rootId] = id
  all[room.id] = mine
  settings.set('threadRead', all)
  return true
}

export function threadUnread(room: Room, thread: Thread, rootId: string) {
  const read = threadReadOf(room, rootId)
  return thread.replies.filter((reply) => !reply.mine && reply.id > read).length
}
