// Editing a message (1.0.21, the design's edit-message.md §2 and §10): what this phone offers a
// message's author and what an edit sends, read from the message's view as the worker gives it
// (`editable`, `edited`), never guessed. The worker decides again (Room#editMessage), and so does
// every device's apply: only the message's own signer, not muted, not removed, not a revoked
// device, a message that is there and not deleted, fewer than COUNT.editsPerMessage edits. No
// React Native here, so the unit tests run it under Node; the words are the English keys the
// screens put through t().

// What a message's actions offer its author: Edit, the row shown off because it was edited as
// often as one may be (`max`), or nothing
export type EditOffer = 'edit' | 'max' | null

type RoomLike = {
  secure?: unknown
  banned?: boolean
  chatMuted?: boolean
  syncing?: boolean
  refused?: boolean
  waiting?: boolean
}

type MessageLike = {
  id?: unknown
  mine?: boolean
  editable?: boolean
  edited?: { at?: unknown; n?: unknown } | null
  pending?: boolean
  deleted?: boolean
  locked?: boolean
  refused?: unknown
  sticker?: unknown
  voice?: unknown
  clip?: unknown
  poll?: unknown
  proposal?: unknown
  meeting?: unknown
  left?: unknown
  renamed?: unknown
  pictured?: unknown
  files?: unknown
  text?: unknown
  thread?: unknown
  mentions?: unknown
}

// The design's words (edit-message.md §8), the same key as the desktop's
export const MAX_EDITED_LINE = "Edited 10 times: that's the most for one message"

// Whether this phone offers Edit on a message: yours, read here, one with words (a text, a reply,
// a thread's reply, code, a link, a caption under files), in a room you may write in. Never a voice
// or video message, a poll, a proposal of times or a meeting's line (their words are what people
// answered), a line Capy writes, a deleted, locked or refused one, a send still on its way, nor a
// sticker on its own (v1: editing it would turn the sticker into words). `editable` is the worker's
// own word for the rest (signed, read here, fewer than `max` edits); past `max` the row shows off,
// saying why
export function editOffer(
  room: RoomLike,
  message: MessageLike | null | undefined,
  max: number | undefined
): EditOffer {
  if (!message || message.mine !== true) return null
  if (room.banned || room.chatMuted || room.syncing || room.refused || room.waiting) return null
  if (message.pending || message.deleted || message.locked || message.refused) return null
  if (message.voice || message.clip) return null
  if (message.poll !== undefined && message.poll !== null) return null
  if (message.proposal !== undefined && message.proposal !== null) return null
  if (message.meeting !== undefined && message.meeting !== null) return null
  if (message.left || message.renamed !== undefined || message.pictured !== undefined) return null
  if (message.sticker) return null
  if (message.editable === true) return 'edit'
  const n = message.edited?.n
  if (typeof max === 'number' && typeof n === 'number' && n >= max) return 'max'
  return null
}

// Whether the edit is of a caption: a message with files keeps them and may lose its words
export function isCaption(message: MessageLike) {
  return Array.isArray(message.files) && message.files.length > 0
}

// The edit strip's title
export function editTitle(message: MessageLike) {
  if (isCaption(message)) return 'Editing the caption'
  if (typeof message.thread === 'string' && message.thread) return 'Editing your reply'
  return 'Editing your message'
}

// What Save does with the field: nothing changed (the strip closes, nothing is written), a text
// message left empty (Save waits: it is deleted, not emptied), too long (Save waits), or saves
export function saveOf({
  text,
  base,
  caption,
  over
}: {
  text: string
  base: string
  caption: boolean
  over: boolean
}): 'unchanged' | 'empty' | 'over' | 'save' {
  const value = text.trim()
  if (over) return 'over'
  if (!caption && value === '') return 'empty'
  if (value === base.trim()) return 'unchanged'
  return 'save'
}

export type Token = { key: string; token: string }

// The people a message's text mentions, as the composer picks them ('@Ana' and whose it is), so an
// edit keeps them lit and a translation lights the same ones
export function mentionTokens(message: MessageLike): Token[] {
  const text = typeof message.text === 'string' ? message.text : ''
  if (!Array.isArray(message.mentions)) return []
  const out: Token[] = []
  for (const mention of message.mentions) {
    const { key, start, end } = mention || {}
    if (typeof key !== 'string' || !Number.isInteger(start) || !Number.isInteger(end)) continue
    if (start < 0 || end > text.length || end <= start + 1 || text[start] !== '@') continue
    const token = text.slice(start, end)
    if (!out.some((item) => item.key === key && item.token === token)) out.push({ key, token })
  }
  return out
}

export type Card = {
  url: string
  title: string
  description?: string
  siteName?: string
  image?: string // base64 of the WebP
}

// A message's card as its view shows it, as add-message and edit-message take it again: the same
// fields, its picture back to the WebP's base64 (the view gives a data: URL)
export function cardOfView(preview: unknown): Card | undefined {
  if (!preview || typeof preview !== 'object') return undefined
  const view = preview as Record<string, unknown>
  if (typeof view.url !== 'string' || typeof view.title !== 'string' || !view.title) {
    return undefined
  }
  const card: Card = { url: view.url, title: view.title }
  if (typeof view.description === 'string' && view.description) {
    card.description = view.description
  }
  if (typeof view.siteName === 'string' && view.siteName) card.siteName = view.siteName
  const prefix = 'data:image/webp;base64,'
  if (typeof view.image === 'string' && view.image.startsWith(prefix)) {
    card.image = view.image.slice(prefix.length)
  }
  return card
}

// The card an edit carries (the orchestrator's answer: an edit goes the way a send does): the
// first card again while the link is the one the message had (no page is fetched for it), the card
// fetched for a new link when it came, and none without a link (the old card goes with it)
export function editCard({
  link,
  oldLink,
  oldCard,
  fresh
}: {
  link: string | null
  oldLink: string | null
  oldCard: Card | undefined
  fresh: Card | undefined
}) {
  if (!link) return undefined
  if (link === oldLink) return oldCard && oldCard.url === link ? oldCard : undefined
  return fresh && fresh.url === link ? fresh : undefined
}

// What an edit left when its room closed (lib/sends.ts keeps it): its words come back only for the
// same message as it was then, never over a text another device of yours wrote meanwhile
export function keptText(
  kept: { id: string; base: string; text: string } | null | undefined,
  id: string,
  base: string
) {
  return kept && kept.id === id && kept.base === base ? kept.text : null
}
