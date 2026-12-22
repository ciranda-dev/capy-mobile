import * as bus from '../worker/bus'
import * as settings from './settings'
import { t } from '../i18n'
import { getMe } from './me'
import { followAccount, lastReadOf, migrateRoomPrefs } from './roomPrefs'
import {
  changed,
  emit,
  endJoin,
  forgetRoom,
  joinedBy,
  resetRooms,
  roomFor,
  rooms,
  state,
  type Member,
  type Message,
  type Room,
  type Task
} from './rooms'

const MAX_HISTORY = 10000

const listOf = (value: unknown): any[] => (Array.isArray(value) ? value : [])
const records = (value: unknown) =>
  listOf(value).filter((item) => item !== null && typeof item === 'object')
const objectOf = (value: unknown) =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as any) : {}

const REFUSALS = ['This room is full', 'This invite has expired', 'The room refused this invite']

let wired = false

export function init() {
  if (wired) return
  wired = true
  settings.subscribe(() => changed())
  bus.on(handle)
}

function handle(message: bus.Message) {
  switch (message.type) {
    case 'identity': {
      const before = state.signedIn
      state.signedIn = message.state === 'ready'
      if (!state.signedIn && before) resetRooms()
      changed()
      break
    }
    case 'rooms': {
      state.listed = true
      const list = records(message.rooms).filter((item) => typeof item.id === 'string')
      const added = list.filter((item) => roomFor(item.id).name === null).map((i) => i.id)
      for (const item of list) {
        const room = roomFor(item.id)
        room.direct =
          typeof item.direct?.key === 'string'
            ? {
                key: item.direct.key,
                name: typeof item.direct.name === 'string' ? item.direct.name : '',
                waiting: item.direct.waiting === true
              }
            : null
        room.name = typeof item.name === 'string' ? item.name : ''
        room.invite = typeof item.invite === 'string' ? item.invite : null
        room.photo = item.photo ?? null
        room.at = Number.isFinite(item.info?.at) ? item.info.at : 0
        room.joined = Number.isFinite(item.info?.joined) ? item.info.joined : null
        room.secure = item.secure || null
        room.banned = item.banned === true
        room.chatMuted = item.muted === true
        room.syncing = Boolean(item.syncing)
        room.here = item.here === true
        room.refused = Boolean(item.refused)
        room.broken = Boolean(item.broken)
        room.waiting = Boolean(item.waiting)
        room.rev++
      }
      followAccount(list)
      migrateRoomPrefs()
      if (added.length > 0) {
        const id = added[added.length - 1]
        if (state.creating) {
          state.creating = false
          emit({ type: 'landed', roomId: id, how: 'created' })
        } else if (state.joining) {
          joinedBy.set(endJoin()!.invite, id)
          emit({ type: 'landed', roomId: id, how: 'joined' })
        }
      }
      changed()
      break
    }
    case 'room-erased': {
      forgetRoom(message.roomId)
      changed()
      emit({ type: 'gone', roomId: message.roomId, erased: message.reason || 'erased' })
      break
    }
    case 'room-left': {
      forgetRoom(message.roomId)
      changed()
      emit({ type: 'gone', roomId: message.roomId })
      break
    }
    case 'room-existing': {
      const was = endJoin()
      if (was) joinedBy.set(was.invite, message.roomId)
      changed()
      emit({ type: 'already-in', roomId: message.roomId, rejoined: message.rejoined === true })
      break
    }
    case 'messages': {
      const room = roomFor(message.roomId)
      const firstBatch = !room.loaded
      room.loaded = true
      const fresh = records(message.messages).filter(
        (item) => typeof item.id === 'string' && insertMessage(room, item as Message) !== -1
      ) as Message[]
      if (fresh.length === 0) return
      changed(room)
      if (!firstBatch) {
        const lastRead = lastReadOf(room)
        const news = fresh.filter((item) => item.id > lastRead)
        if (news.length) emit({ type: 'fresh', roomId: room.id, messages: news })
      }
      break
    }
    case 'messages-changed': {
      const room = roomFor(message.roomId)
      const any = records(message.messages).filter((item) => replaceMessage(room, item as Message))
      if (any.length) changed(room)
      break
    }
    case 'older': {
      const room = roomFor(message.roomId)
      room.askedOlder = false
      const list = records(message.messages)
      if (list.length === 0) room.reachedStart = true
      for (const item of list) insertMessage(room, item as Message)
      changed(room)
      break
    }
    case 'members': {
      const room = roomFor(message.roomId)
      room.members = new Map(
        records(message.members)
          .filter((member) => typeof member.key === 'string')
          .map((member) => [member.key, member as Member])
      )
      changed(room)
      break
    }
    case 'call': {
      const room = roomFor(message.roomId)
      const before = callLook(room)
      room.call = records(message.people) as Room['call']
      const me = getMe()
      const mine = Array.isArray(message.mine) ? message.mine.filter(Boolean) : []
      if (me && mine.length > 0 && !room.call.some((person) => person?.me)) {
        room.call.push({
          key: me.key,
          me: false,
          mine: true,
          huddle: mine.some((device: any) => device?.huddle === true)
        })
      }
      room.callInfo = {
        callId: message.callId ?? null,
        callMs: message.callMs,
        limit: message.limit
      }
      if (callLook(room) !== before) changed(room, { bubbles: false })
      break
    }
    case 'tasks': {
      if (message.open) return
      const room = roomFor(message.roomId)
      room.tasks = records(message.tasks) as Task[]
      changed(room)
      break
    }
    case 'calls': {
      const room = roomFor(message.roomId)
      room.calls = records(message.calls)
      changed(room)
      break
    }
    case 'meetings': {
      if (typeof message.roomId !== 'string') return
      const room = roomFor(message.roomId)
      room.meetings = records(message.meetings)
      changed(room)
      break
    }
    case 'peers': {
      const room = roomFor(message.roomId)
      const count = Number.isFinite(message.count) ? message.count : 0
      if (count === room.peers) break
      room.peers = count
      changed(room, { bubbles: false })
      break
    }
    case 'typing': {
      // redrawing the bubbles for typing held the thread your keys wait on
      const room = roomFor(message.roomId)
      const typing = listOf(message.keys).filter((key) => typeof key === 'string')
      if (typing.join('\n') === room.typing.join('\n')) break
      room.typing = typing
      changed(room, { bubbles: false })
      break
    }
    case 'receipts': {
      const room = roomFor(message.roomId)
      room.receipts = objectOf(message.receipts)
      changed(room)
      break
    }
    case 'delivered': {
      const room = roomFor(message.roomId)
      room.delivered = objectOf(message.delivered)
      changed(room)
      break
    }
    case 'reactions': {
      const room = roomFor(message.roomId)
      room.reactions = objectOf(message.reactions)
      changed(room)
      break
    }
    case 'pins': {
      const room = roomFor(message.roomId)
      room.pins = records(message.pins) as Room['pins']
      changed(room)
      break
    }
    case 'error': {
      const { request, roomId } = message
      const text = typeof message.message === 'string' ? message.message : ''
      if (request === 'older' && roomId) {
        const room = rooms.get(roomId)
        if (room) {
          room.askedOlder = false
          room.olderFailed++
          changed(room, { bubbles: false })
        }
      }
      if (request === 'add-room' && state.creating) {
        state.creating = false
        changed()
        emit({ type: 'create-failed' })
      }
      if (request === 'join-room' && state.joining) {
        const was = endJoin()!
        changed()
        emit({
          type: 'join-failed',
          invite: was.invite,
          message: REFUSALS.includes(text)
            ? t('{reason}. Ask whoever invited you for a new invite.', { reason: t(text) })
            : t("That invite doesn't work. Ask for a new one, or check you pasted all of it.")
        })
      }
      emit({ type: 'error', request, roomId, message: text })
      break
    }
  }
}

function callLook(room: Room) {
  const people = Array.isArray(room.call) ? room.call : []
  return JSON.stringify([
    room.callInfo?.callId ?? null,
    room.callInfo?.limit ?? null,
    people.map((person: any) => [person?.key, person?.me === true, person?.huddle === true])
  ])
}

function insertMessage(room: Room, message: Message) {
  if (room.known.has(message.id)) return -1
  room.known.add(message.id)
  let i = room.history.length
  while (i > 0 && room.history[i - 1].id > message.id) i--
  room.history.splice(i, 0, message)
  if (room.history.length > MAX_HISTORY) {
    room.known.delete(room.history.shift()!.id)
    room.reachedStart = false
  }
  return i
}

function replaceMessage(room: Room, message: Message) {
  const index = room.history.findIndex((other) => other.id === message.id)
  if (index === -1) return false
  room.history[index] = message
  return true
}
