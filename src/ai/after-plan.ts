// What this phone prepares by itself once a call is over for it (after-call.ts), the parts that need
// nothing else: the desktop's renderer/js/views/call/after-plan.js, the same rules in TypeScript.
// Pure, no imports, so test/ai-after-plan.test.ts runs it in Node.

// The helpers, in the order they run, one after the other on the one model: your minutes, then the
// decisions, tasks and unanswered questions to add with a tap, then the chapters
export const STEPS = ['minutes', 'found', 'chapters'] as const
export type Step = (typeof STEPS)[number]
// Lines said that a call needs before anything is prepared (a call where nothing was transcribed
// has nothing to write from)
export const MIN_SPOKEN = 1
// A call this phone was in and never got its notes for is prepared at the next start only if it
// ended this recently: an old one waits for a tap
export const CATCH_UP_FOR = 2 * 24 * 60 * 60 * 1000
export const KEPT = 100 // calls a phone remembers being in, and having prepared

export type Wants = { minutes?: boolean; findings?: boolean; questions?: boolean }

export function spokenOf(segments: unknown) {
  return (Array.isArray(segments) ? segments : []).filter(
    (segment) => typeof segment?.text === 'string' && segment.text.trim() !== ''
  ).length
}

export function worthPreparing(segments: unknown) {
  return spokenOf(segments) >= MIN_SPOKEN
}

// Which helpers run for a call, in order. wants: the switches in Settings → Notes & AI
export function stepsOf(wants: Wants = {}): Step[] {
  return STEPS.filter((step) => {
    if (step === 'minutes') return wants.minutes !== false
    if (step === 'found') return wants.findings !== false || wants.questions !== false
    return true
  })
}

// The kinds the found step looks for: [] when both switches are off
export function foundKinds(wants: Wants = {}): ('findings' | 'questions')[] {
  return [
    ...(wants.findings !== false ? (['findings'] as const) : []),
    ...(wants.questions !== false ? (['questions'] as const) : [])
  ]
}

// ---- What each helper is doing, a row each, as it truly runs (the desktop's 16g)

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

// The rows again for a new run of some steps (all that aren't done when `steps` is null): those rows
// wait again; the others keep what they had; a switch decides as it is now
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

// The steps that still have something to do: a row of theirs that isn't done or off
export function stepsLeft(rows: Rows | null | undefined, steps: Step[]) {
  return steps.filter((step) =>
    ROWS.some(
      (row) => ROW_STEP[row] === step && !['done', 'off'].includes(rows?.[row]?.state || 'waiting')
    )
  )
}

// A row's bar: the share done, only while it runs and a count of more than one part says where it
// is; null when nothing measures it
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

// What ran gave way (a call began, Capy left the front, something you asked for went first)
export function paused(rows: Rows): Rows {
  const out = { ...rows }
  for (const row of ROWS) if (out[row]?.state === 'running') out[row] = { state: 'waiting' }
  return out
}

// The list with an id added at the end once, the oldest going past `max`
export function remember(list: unknown, id: string, max = KEPT): string[] {
  const next = (Array.isArray(list) ? list : []).filter((one) => one !== id)
  next.push(id)
  return next.slice(-max)
}

export type Joined = { roomId: string; callId: string }
export type CallInfo = { id: string; endedAt?: number | null; segments?: number }

// The calls to prepare now, at a start: ones this phone was in, that the room says are over with
// something said, that ended within CATCH_UP_FOR, and that were not prepared already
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

// The minutes the notes show: yours, written on this phone, first; else the ones the room has
// (another person's, or an older app's), with whose they are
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
