export const STEPS = ['minutes', 'found', 'chapters'] as const
export type Step = (typeof STEPS)[number]
export const MIN_SPOKEN = 1
export const CATCH_UP_FOR = 2 * 24 * 60 * 60 * 1000
export const KEPT = 100

export type Wants = { minutes?: boolean; findings?: boolean; questions?: boolean }

export function spokenOf(segments: unknown) {
  return (Array.isArray(segments) ? segments : []).filter(
    (segment) => typeof segment?.text === 'string' && segment.text.trim() !== ''
  ).length
}

export function worthPreparing(segments: unknown) {
  return spokenOf(segments) >= MIN_SPOKEN
}

export function stepsOf(wants: Wants = {}): Step[] {
  return STEPS.filter((step) => {
    if (step === 'minutes') return wants.minutes !== false
    if (step === 'found') return wants.findings !== false || wants.questions !== false
    return true
  })
}

export function foundKinds(wants: Wants = {}): ('findings' | 'questions')[] {
  return [
    ...(wants.findings !== false ? (['findings'] as const) : []),
    ...(wants.questions !== false ? (['questions'] as const) : [])
  ]
}

export const ROWS = ['minutes', 'findings', 'questions', 'chapters'] as const
export type RowName = (typeof ROWS)[number]
export const ROW_STEP: Record<RowName, Step> = {
  minutes: 'minutes',
  findings: 'found',
  questions: 'found',
  chapters: 'chapters'
}

export type RowState = 'waiting' | 'running' | 'done' | 'failed' | 'skipped' | 'off'
export type Row = {
  state: RowState
  done?: number
  total?: number
  count?: number
  decisions?: number
  tasks?: number
  error?: string
}
export type Rows = Record<RowName, Row>

export function rowsFor(wants: Wants = {}): Rows {
  return {
    minutes: { state: wants.minutes !== false ? 'waiting' : 'off' },
    findings: { state: wants.findings !== false ? 'waiting' : 'off' },
    questions: { state: wants.questions !== false ? 'waiting' : 'off' },
    chapters: { state: 'waiting' }
  }
}

export function rowsAgain(
  rows: Rows | null | undefined,
  wants: Wants = {},
  steps: Step[] | null = null
) {
  const fresh = rowsFor(wants)
  const out = {} as Rows
  for (const row of ROWS) {
    const was = rows?.[row]
    const again = steps === null ? was?.state !== 'done' : steps.includes(ROW_STEP[row])
    const switched = fresh[row].state === 'off' || was?.state === 'off'
    out[row] = !was || again || switched ? fresh[row] : was
  }
  return out
}

export function stepsLeft(rows: Rows | null | undefined, steps: Step[]) {
  return steps.filter((step) =>
    ROWS.some(
      (row) => ROW_STEP[row] === step && !['done', 'off'].includes(rows?.[row]?.state || 'waiting')
    )
  )
}

export function shareOf(row: Row | null | undefined) {
  if (row?.state !== 'running') return null
  const { done, total } = row
  if (!Number.isInteger(done) || !Number.isInteger(total) || (total as number) < 2) return null
  if ((done as number) < 0 || (done as number) > (total as number)) return null
  return (done as number) / (total as number)
}

export function settled(rows: Rows | null | undefined) {
  return !!rows && ROWS.every((row) => !['waiting', 'running'].includes(rows[row]?.state))
}

export function paused(rows: Rows): Rows {
  const out = { ...rows }
  for (const row of ROWS) if (out[row]?.state === 'running') out[row] = { state: 'waiting' }
  return out
}

export function remember(list: unknown, id: string, max = KEPT): string[] {
  const next = (Array.isArray(list) ? list : []).filter((one) => one !== id)
  next.push(id)
  return next.slice(-max)
}

export type Joined = { roomId: string; callId: string }
export type CallInfo = { id: string; endedAt?: number | null; segments?: number }

export function missedOf(
  joined: Joined[] | unknown,
  done: string[] | unknown,
  calls: Map<string, CallInfo[]>,
  now: number
): Joined[] {
  const finished = new Set(Array.isArray(done) ? done : [])
  const out: Joined[] = []
  for (const entry of Array.isArray(joined) ? (joined as Joined[]) : []) {
    if (!entry || finished.has(entry.callId)) continue
    const call = (calls.get(entry.roomId) || []).find((one) => one.id === entry.callId)
    if (!call || !call.endedAt || !((call.segments ?? 0) >= MIN_SPOKEN)) continue
    if (now - call.endedAt > CATCH_UP_FOR) continue
    out.push({ roomId: entry.roomId, callId: entry.callId })
  }
  return out
}

export function minutesShown(
  mine: { minutes: any; model?: string; at?: number } | null | undefined,
  shared: any,
  me: string
) {
  if (mine?.minutes) {
    return { minutes: { ...mine.minutes, by: me, at: mine.at, model: mine.model }, mine: true }
  }
  if (shared) return { minutes: shared, mine: shared.by === me }
  return null
}
