// The room a route names. In a dev build only, a dev link may say `roomId=first` for the room on
// top of the list (capy://dev/chat.Chat?roomId=first), since a simulator can't be tapped to open one
/* global __DEV__ */
import { File, Paths } from 'expo-file-system'
import { listedRooms, roomOrder } from '../../../store/rooms'

export function roomIdOf(param: unknown) {
  const id = String(param || '')
  if (__DEV__ && id === 'first') return roomOrder(listedRooms())[0]?.id || ''
  return id
}

// Dev builds only: capy://dev/chat.Chat?roomId=…&dump=1 writes the room's newest messages (id,
// mine, text, thread) to Documents/capy-dev-chat.json, so a check on a simulator can reply, react
// or open a thread by id with capy://dev/send (nothing of the words or keys is in it)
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

// Dev builds only: the message a dev link names (an id, or 'last' for the newest)
export function devMessage(room: { history: any[] } | null, id: unknown) {
  if (!__DEV__ || !room || typeof id !== 'string' || !id) return null
  if (id === 'last') return [...room.history].reverse().find((m) => !m.deleted && !m.thread) || null
  return room.history.find((message) => message.id === id) || null
}

// Dev builds only: the rows on screen a dev link can swipe to reply (parts/Bubble.tsx), by message
// id: capy://dev/chat.Chat?roomId=…&swipe=<id | last>&dx=60&release=0|1 pulls that row dx toward
// the middle, as a finger would, and lets go when release=1 (a reply past the line)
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
