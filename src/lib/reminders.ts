export const DAY = 24 * 60 * 60 * 1000
export const FIRST_LATER = 7 * DAY
export const LATER = 30 * DAY
export const SETTLE = 30 * DAY
export const QUIET_START = 3 * DAY
export const KINDS = ['words', 'lock', 'device'] as const

export type Kind = (typeof KINDS)[number]
export type EntryState = 'new' | 'later' | 'never' | 'done'
export type Entry = { state: EntryState; until: number; first: number | null }
export type NudgeRecord = { since: number; devices: number | null } & Partial<{
  [kind in Kind]: Entry
}>
export type Nudge = 'save' | 'check' | 'lock' | 'device'

const STATES = new Set<string>(['new', 'later', 'never', 'done'])

function number(value: unknown, fallback: number): number
function number(value: unknown, fallback: null): number | null
function number(value: unknown, fallback: number | null) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
}

export function cleanRecord(raw: unknown): NudgeRecord | null {
  if (!raw || typeof raw !== 'object') return null
  const from = raw as { [field: string]: unknown }
  const record: NudgeRecord = { since: number(from.since, 0), devices: number(from.devices, null) }
  for (const kind of KINDS) {
    const entry = from[kind] as { [field: string]: unknown } | undefined
    if (!entry || typeof entry !== 'object' || !STATES.has(String(entry.state))) continue
    record[kind] = {
      state: entry.state as EntryState,
      until: number(entry.until, 0),
      first: number(entry.first, null)
    }
  }
  return record
}

export function startRecord(words: 'new' | 'done' | null, now: number): NudgeRecord {
  const record: NudgeRecord = { since: now, devices: null }
  if (words) record.words = { state: words, until: 0, first: null }
  return record
}

export function putOffEntry(record: NudgeRecord, kind: Kind, now: number): NudgeRecord {
  const before = record[kind]
  const again = Boolean(before?.first)
  const wait = kind === 'words' && !again ? FIRST_LATER : LATER
  return {
    ...record,
    [kind]: { state: 'later', until: now + wait, first: again && before ? before.first : now }
  }
}

export function settleEntry(record: NudgeRecord, kind: Kind, state: 'never' | 'done'): NudgeRecord {
  return { ...record, [kind]: { ...(record[kind] || { until: 0, first: null }), state } }
}

export function sawDevicesRecord(record: NudgeRecord, count: number, now: number): NudgeRecord {
  if (!Number.isFinite(count) || count < 1 || record.devices === count) return record
  const next: NudgeRecord = { ...record, devices: count }
  if (record.devices === 1 && count >= 2 && record.words?.state === 'later') {
    next.words = { ...record.words, until: now }
  }
  return next
}

export function nextNudge({
  record,
  now,
  checked = false,
  shown = false,
  linked = false,
  hasRoom = false,
  lockSet = null as boolean | null,
  devices = null as number | null
}: {
  record: NudgeRecord | null
  now: number
  checked?: boolean
  shown?: boolean
  linked?: boolean
  hasRoom?: boolean
  lockSet?: boolean | null
  devices?: number | null
}): Nudge | null {
  if (!record) return null
  const words = record.words
  if (words && !linked && !checked) {
    if (words.state === 'new') return hasRoom ? (shown ? 'check' : 'save') : null
    if (words.state === 'later' && now >= words.until) return shown ? 'check' : 'save'
    if (!settled(words, now)) return null
  }
  if (!(now >= record.since + QUIET_START)) return null
  if (lockSet === null) return null
  if (!lockSet) {
    const lock = record.lock || { state: 'new', until: 0, first: null }
    if (dueOf(lock, now)) return 'lock'
    if (!settled(lock, now)) return null
  }
  if (!linked && devices === 1) {
    const device = record.device || { state: 'new', until: 0, first: null }
    if (dueOf(device, now)) return 'device'
  }
  return null
}

function dueOf(entry: Entry, now: number) {
  return entry.state === 'new' || (entry.state === 'later' && now >= entry.until)
}

function settled(entry: Entry, now: number) {
  if (entry.state === 'done' || entry.state === 'never') return true
  return entry.state === 'later' && entry.first !== null && now - entry.first >= SETTLE
}

export function neverShownOn(record: NudgeRecord | null, checked: boolean, shownAt: number | null) {
  return Boolean(record?.words) && !checked && shownAt === null
}
