/* global __DEV__ */
import { File, Paths } from 'expo-file-system'
import { listedRooms } from '../../../store/rooms'
import { roomOrder } from '../../../store/roomList'

export function roomIdOf(param: unknown) {
  const id = String(param || '')
  if (__DEV__ && id === 'first') return roomOrder(listedRooms())[0]?.id || ''
  return id
}

export function dumpChat(room: { id: string; history: any[] } | null) {
  if (!__DEV__ || !room) return
  try {
    const messages = room.history.slice(-30).map((message) => ({
      id: message.id,
      mine: !!message.mine,
      text: typeof message.text === 'string' ? message.text.slice(0, 80) : '',
      thread: message.thread || null
    }))
    new File(Paths.document, 'capy-dev-chat.json').write(
      JSON.stringify({ roomId: room.id, messages })
    )
  } catch {}
}

export function devMessage(room: { history: any[] } | null, id: unknown) {
  if (!__DEV__ || !room || typeof id !== 'string' || !id) return null
  if (id === 'last') return [...room.history].reverse().find((m) => !m.deleted && !m.thread) || null
  return room.history.find((message) => message.id === id) || null
}

const rows = new Map<string, (dx: number, release: boolean) => void>()

export function devRow(id: string, swipe: (dx: number, release: boolean) => void) {
  if (!__DEV__) return () => {}
  rows.set(id, swipe)
  return () => {
    if (rows.get(id) === swipe) rows.delete(id)
  }
}

export function devSwipe(id: string, dx: number, release: boolean) {
  if (!__DEV__) return false
  const swipe = rows.get(id)
  if (!swipe) {
    console.warn('dev swipe: no row on screen is', id)
    return false
  }
  swipe(dx, release)
  return true
}
