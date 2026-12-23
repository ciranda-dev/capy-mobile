export const REASONS = [
  { id: 'spam', label: 'Spam or ads' },
  { id: 'harassment', label: 'Harassment or bullying' },
  { id: 'hate', label: 'Hate speech' },
  { id: 'violence', label: 'Violence or threats' },
  { id: 'sexual', label: 'Sexual content' },
  { id: 'other', label: 'Something else' }
] as const

export type Reason = (typeof REASONS)[number]['id']

export function reasonLabel(id: string) {
  return REASONS.find((reason) => reason.id === id)?.label ?? 'Something else'
}

type RoomLike = { secure?: unknown; banned?: boolean }
type MessageLike = {
  from?: unknown
  mine?: boolean
  verified?: boolean
  deleted?: boolean
  left?: boolean
  joined?: boolean
  removed?: boolean
  renamed?: unknown
  pictured?: unknown
  meeting?: unknown
  locked?: boolean
  refused?: unknown
}

const KEY = /^[0-9a-f]{64}$/

export function mayReportMessage(room: RoomLike, message: MessageLike | null | undefined) {
  if (!message || room.secure || room.banned) return false
  if (message.mine || !message.verified || message.deleted || message.locked) return false
  if (message.refused) return false
  if (message.left || message.renamed !== undefined || message.pictured !== undefined) return false
  if (message.joined || message.removed) return false
  if (message.meeting) return false
  return typeof message.from === 'string' && KEY.test(message.from)
}

type MemberLike = { key?: string; me?: boolean; left?: boolean; banned?: boolean }

export function mayReportPerson(room: RoomLike, member: MemberLike | null | undefined) {
  if (!member || member.me || member.banned || room.secure || room.banned) return false
  return typeof member.key === 'string' && KEY.test(member.key)
}

export type Report = {
  id: string
  at: number
  reason: string
  note: string
  from: { key: string; name: string }
  target: { key: string; name: string; muted?: boolean; banned?: boolean }
  message: {
    id: string
    text: string
    deleted: boolean
    snapshot?: 'checked' | 'unchecked' | 'refused'
    edited?: number
    editedSince?: boolean
    now?: string
  } | null
}

export function snapshotLine(message: Report['message']) {
  if (!message || message.deleted) return ''
  if (message.snapshot === 'checked') return 'Reported text'
  if (message.snapshot === 'unchecked') return 'As the reporter’s Capy saw it; edited again since'
  if (message.snapshot === 'refused') return "The reported text didn't match"
  return ''
}

export function editedSinceOf(message: Report['message']) {
  if (!message || message.deleted || message.editedSince !== true) return null
  return { now: typeof message.now === 'string' ? message.now : '' }
}

export function reportsOf(list: unknown): Report[] {
  if (!Array.isArray(list)) return []
  return list.filter(
    (item): item is Report =>
      !!item &&
      typeof item === 'object' &&
      typeof item.id === 'string' &&
      typeof item.at === 'number' &&
      typeof item.reason === 'string' &&
      typeof item.note === 'string' &&
      !!item.from &&
      typeof item.from.key === 'string' &&
      !!item.target &&
      typeof item.target.key === 'string' &&
      (item.message === null || (!!item.message && typeof item.message.id === 'string'))
  )
}

export function reportActions(report: Report, runs: boolean) {
  const actions: ('delete' | 'mute' | 'remove' | 'dismiss')[] = []
  if (report.message && !report.message.deleted) actions.push('delete')
  if (runs && !report.target.muted && !report.target.banned) actions.push('mute')
  if (runs && !report.target.banned) actions.push('remove')
  actions.push('dismiss')
  return actions
}
