// What a composer answers (9.1): a message's Reply (from the actions sheet or a swipe) puts it here,
// and the composer of that room (or that thread) shows "Replying to …" over its field and sends its
// next message as a reply to it. One per composer: a room's, or one of its threads'. Since 1.0.21 a
// message's Edit too (its author's): the composer shows "Editing your message" in the reply bar's
// place, its field takes the message's text and Save sends the edit. A composer is replying or
// editing, never both: starting one ends the other (the edited text is dropped, the message stays
// as it was).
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

// A message is being swiped to reply (0.0.4 item 1, parts/Bubble.tsx): its list holds still
export const swiping = cell(false)

export const composerKey = (roomId: string, thread?: string | null) =>
  roomId + (thread ? ':' + thread : '')

// A copy each time, so the composer takes the keyboard again for the same message replied to twice
export function replyTo(roomId: string, message: any, thread?: string | null) {
  editing.delete(composerKey(roomId, thread))
  replying.set(composerKey(roomId, thread), message ? { ...message } : message)
}

export function clearReply(roomId: string, thread?: string | null) {
  replying.delete(composerKey(roomId, thread))
}

// ---- Editing (1.0.21, the design's edit-message.md §10)

export type Editing = {
  id: string // the message's
  base: string // its text when the edit began: unchanged, Save writes nothing
  start: string // what the field starts with: that text, or what this edit had when its room closed
  caption: boolean // a message with files: its caption, which may be emptied (the files stay)
  title: string // the strip's title, an English key
  mentions: Token[] // who its text mentions, still lit while the words are there
  link: string | null // the link its card was made of
  card: Card | undefined // that card, as an edit sends it again
  turn: number // each Edit: the same message picked twice takes the keyboard again
}

export const editing = keyed<Editing>()
let turns = 0

// Edit, from a message's actions: the composer of its list (the room's, or the thread's) edits it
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
