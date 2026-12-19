import { cell, keyed } from './live'
import {
  cardOfView,
  editTitle,
  isCaption,
  keptText,
  mentionTokens,
  type Card,
  type Token
} from './editRules'
import { firstLink } from './links'
import { keptEditOf } from './sends'

export const replying = keyed<any | null>()

export const swiping = cell(false)

export const composerKey = (roomId: string, thread?: string | null) =>
  roomId + (thread ? ':' + thread : '')

export function replyTo(roomId: string, message: any, thread?: string | null) {
  editing.delete(composerKey(roomId, thread))
  replying.set(composerKey(roomId, thread), message ? { ...message } : message)
}

export function clearReply(roomId: string, thread?: string | null) {
  replying.delete(composerKey(roomId, thread))
}

export type Editing = {
  id: string
  base: string
  start: string
  caption: boolean
  title: string
  mentions: Token[]
  link: string | null
  card: Card | undefined
  turn: number
}

export const editing = keyed<Editing>()
let turns = 0

export function editMessage(roomId: string, message: any, thread?: string | null) {
  const key = composerKey(roomId, thread)
  const base = typeof message?.text === 'string' ? message.text : ''
  replying.delete(key)
  editing.set(key, {
    id: message.id,
    base,
    start: keptText(keptEditOf(roomId, thread), message.id, base) ?? base,
    caption: isCaption(message),
    title: editTitle(message),
    mentions: mentionTokens(message),
    link: firstLink(base),
    card: cardOfView(message.preview),
    turn: ++turns
  })
}

export function endEdit(roomId: string, thread?: string | null) {
  editing.delete(composerKey(roomId, thread))
}
