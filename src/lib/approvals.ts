const KEY = /^[0-9a-f]{64}$/
const DIGEST = /^[0-9a-f]{64}$/

export type Approval = { digest: string; by: string[]; earlier: string[] }

const keysOf = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(
    (key): key is string => typeof key === 'string' && KEY.test(key)
  )

export function approvalOf(raw: any): Approval | null {
  if (!raw || typeof raw !== 'object' || typeof raw.digest !== 'string') return null
  if (!DIGEST.test(raw.digest)) return null
  const by = [...new Set(keysOf(raw.by))]
  const earlier = keysOf(raw.earlier).filter((key) => !by.includes(key))
  return { digest: raw.digest, by, earlier }
}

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

export function approverOrder(by: string[], me: string) {
  return by.includes(me) ? [me, ...by.filter((key) => key !== me)] : [...by]
}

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

export function sourcesOf(own: any, shared: any) {
  const hasOwn = !!own && typeof own === 'object'
  const hasShared = !!shared && typeof shared === 'object'
  const same = hasOwn && hasShared && sameMinutes(own, shared)
  return { both: hasOwn && hasShared && !same, same, own: hasOwn, shared: hasShared }
}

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

export function shortDigest(digest: string) {
  return DIGEST.test(digest) ? digest.slice(0, 8) + '…' + digest.slice(-4) : ''
}

export function readToEnd(offset: number, viewport: number, content: number, slack = 24) {
  if (!(viewport > 0) || !(content > 0)) return false
  return offset + viewport >= content - slack
}
