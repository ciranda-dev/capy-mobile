// Reports (0.0.4, NEXT-ROUND-MOBILE-0.0.4 D2: as Keet has them, for the stores' rules on what people
// write to each other; blocks are blockRules.ts). What may be reported, and what the room's owner and
// admins may do with a report: the worker decides it again (capy-worker's reports.js,
// Account#report), so these only keep a screen from offering what it would refuse. No React Native
// here, so the unit tests run it under Node; the words are the English keys the screens put through
// t(). The desktop keeps the same rules (renderer/js/views/chat/reports.js).

// The worker's reasons (reports.REASONS), each with the words its row shows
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
  renamed?: unknown
  pictured?: unknown
  meeting?: unknown
  locked?: boolean
  refused?: unknown
}

const KEY = /^[0-9a-f]{64}$/

// Whether a message may be reported: someone else's, signed by them (so the report names who wrote
// it), still there and readable here, an ordinary message (not a line Capy writes), in an open room
// you're still in. A secure room keeps nothing but its chat and has no key box to seal a report with
export function mayReportMessage(room: RoomLike, message: MessageLike | null | undefined) {
  if (!message || room.secure || room.banned) return false
  if (message.mine || !message.verified || message.deleted || message.locked) return false
  if (message.refused) return false
  if (message.left || message.renamed !== undefined || message.pictured !== undefined) return false
  if (message.meeting) return false
  return typeof message.from === 'string' && KEY.test(message.from)
}

type MemberLike = { key?: string; me?: boolean; left?: boolean; banned?: boolean }

// Whether a person may be reported from their card: someone else, still in an open room you're in
// (someone the room removed is out of it already)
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
  // 1.0.21: a report seals the text as it was when it was sent (capy-worker's reports.js), so an
  // edit hides nothing: `snapshot` says what `text` is, `editedSince` that the message was edited
  // after the report, and `now` what it says now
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

// What the text a report shows is (1.0.21), in the contract's words: the reported text, checked
// here against its author's own sealed box; the reporter's copy of a version the room no longer has
// (edited again since), which nobody can check; or a copy that isn't what the message said (only a
// modified app sends one), when the text shown is the message as it reads now. A report from an
// app before 1.0.21 sealed no text: nothing to say, as before
export function snapshotLine(message: Report['message']) {
  if (!message || message.deleted) return ''
  if (message.snapshot === 'checked') return 'Reported text'
  if (message.snapshot === 'unchecked') return 'As the reporter’s Capy saw it; edited again since'
  if (message.snapshot === 'refused') return "The reported text didn't match"
  return ''
}

// Whether the message was edited after the report, and what it says now (the panel's "Edited
// since"); null when it wasn't, or nothing of it is here
export function editedSinceOf(message: Report['message']) {
  if (!message || message.deleted || message.editedSince !== true) return null
  return { now: typeof message.now === 'string' ? message.now : '' }
}

// The worker's reports as they come ('reports', 'get-reports'): only what has a report's shape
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

// What a report's card offers whoever runs the room, as the members list says they may act on the
// person (`runs`: mute, remove, let back in; never on the owner, nor an admin unless you own it):
// delete the message while it's there (the owner and admins delete anyone's), mute and remove the
// person while they aren't, and always let the report go on this device
export function reportActions(report: Report, runs: boolean) {
  const actions: ('delete' | 'mute' | 'remove' | 'dismiss')[] = []
  if (report.message && !report.message.deleted) actions.push('delete')
  if (runs && !report.target.muted && !report.target.banned) actions.push('mute')
  if (runs && !report.target.banned) actions.push('remove')
  actions.push('dismiss')
  return actions
}
