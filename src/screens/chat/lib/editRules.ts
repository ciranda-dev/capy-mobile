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
  joined?: unknown
  removed?: unknown
  renamed?: unknown
  pictured?: unknown
  files?: unknown
  text?: unknown
  thread?: unknown
  mentions?: unknown
}

export const MAX_EDITED_LINE = "Edited 10 times: that's the most for one message"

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
  if (message.joined || message.removed) return null
  if (message.sticker) return null
  if (message.editable === true) return 'edit'
  const n = message.edited?.n
  if (typeof max === 'number' && typeof n === 'number' && n >= max) return 'max'
  return null
}

export function isCaption(message: MessageLike) {
  return Array.isArray(message.files) && message.files.length > 0
}

export function editTitle(message: MessageLike) {
  if (isCaption(message)) return 'Editing the caption'
  if (typeof message.thread === 'string' && message.thread) return 'Editing your reply'
  return 'Editing your message'
}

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
  image?: string
}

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

export function keptText(
  kept: { id: string; base: string; text: string } | null | undefined,
  id: string,
  base: string
) {
  return kept && kept.id === id && kept.base === base ? kept.text : null
}
