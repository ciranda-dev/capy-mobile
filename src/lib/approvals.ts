// Approving a call's minutes (desktop 1.0.21, the phone's 0.0.11; capy-worker's votes.js): a
// member approves the room's shared minutes of a call, the one record the room holds (the first
// written), never a phone's or a computer's own. An approval is signed with the member's identity
// and seen by everyone in the room; it names the digest of exactly the words it approves, so it
// never counts for other words, and v1 can't take it back. What the Notes screen decides from what
// the worker says (get-notes' minutes, the pushed `approvals`): which text is on screen, who
// approved it, whether you may, and the reading guard of the confirm. No React Native here (the
// unit tests run it under Node); the words are the English keys the screens put through t().

const KEY = /^[0-9a-f]{64}$/
const DIGEST = /^[0-9a-f]{64}$/

export type Approval = { digest: string; by: string[]; earlier: string[] }

const keysOf = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(
    (key): key is string => typeof key === 'string' && KEY.test(key)
  )

// One call's approvals as the worker pushes them ('approvals': { digest, by, earlier }), or null
export function approvalOf(raw: any): Approval | null {
  if (!raw || typeof raw !== 'object' || typeof raw.digest !== 'string') return null
  if (!DIGEST.test(raw.digest)) return null
  const by = [...new Set(keysOf(raw.by))]
  const earlier = keysOf(raw.earlier).filter((key) => !by.includes(key))
  return { digest: raw.digest, by, earlier }
}

// Who approved the minutes on screen: the pushed approvals when they name these words (the same
// digest), else what get-notes said with them. Approvals of other words are never counted for these
export function approvalsFor(minutes: any, pushed: Approval | null | undefined): Approval | null {
  const digest = typeof minutes?.digest === 'string' ? minutes.digest : ''
  if (!DIGEST.test(digest)) return null
  if (pushed && pushed.digest === digest) return pushed
  return (
    approvalOf({ digest, by: minutes.approvedBy, earlier: minutes.approvedEarlier }) || {
      digest,
      by: [],
      earlier: []
    }
  )
}

// The order "Approved by" names people in: you first (read as "you"), then the others as the
// worker lists them
export function approverOrder(by: string[], me: string) {
  return by.includes(me) ? [me, ...by.filter((key) => key !== me)] : [...by]
}

// The fields of the minutes that are their words, without what get-notes adds about them (who wrote
// them and when, the digest, the approvals), to tell whether two copies say the same
const ABOUT = new Set([
  'by',
  'at',
  'model',
  'digest',
  'approvedBy',
  'approvedEarlier',
  'mayApprove'
])

function wordsOf(minutes: any) {
  if (!minutes || typeof minutes !== 'object') return ''
  const words: Record<string, unknown> = {}
  for (const key of Object.keys(minutes).sort()) if (!ABOUT.has(key)) words[key] = minutes[key]
  return JSON.stringify(words)
}

export function sameMinutes(a: any, b: any) {
  return !!a && !!b && wordsOf(a) === wordsOf(b)
}

// Which minutes the tab can show: this phone's own (written here after the call), the room's (the
// shared record), or both when they say different things (a switch then picks between them; the
// room's text is the one people approve). `same`: this phone's own are the room's
export function sourcesOf(own: any, shared: any) {
  const hasOwn = !!own && typeof own === 'object'
  const hasShared = !!shared && typeof shared === 'object'
  const same = hasOwn && hasShared && sameMinutes(own, shared)
  return { both: hasOwn && hasShared && !same, same, own: hasOwn, shared: hasShared }
}

// What the Approval card offers you: whether you approved these words, whether the Approve button
// shows (you may, and you haven't), and whether to say you can't while muted
export function blockOf({
  approval,
  me,
  mayApprove,
  muted
}: {
  approval: Approval | null
  me: string
  mayApprove: boolean
  muted: boolean
}) {
  const approved = !!approval && !!me && approval.by.includes(me)
  return {
    approved,
    button: !approved && mayApprove && !muted && !!me,
    mutedLine: !approved && muted
  }
}

// The digest short, as the confirm shows it: its first 8 hex, an ellipsis, its last 4
export function shortDigest(digest: string) {
  return DIGEST.test(digest) ? digest.slice(0, 8) + '…' + digest.slice(-4) : ''
}

// The confirm's reading guard: Approve turns on once the text was scrolled to its end, or when it
// fits with no scroll. Not a proof that anyone read it: it stops the reflex tap
export function readToEnd(offset: number, viewport: number, content: number, slack = 24) {
  if (!(viewport > 0) || !(content > 0)) return false
  return offset + viewport >= content - slack
}
