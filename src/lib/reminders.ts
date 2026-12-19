// 0.0.4 (item 16; the desktop's 1.0.17 js/reminders.js, items 11b and 11c): the first run goes
// into Capy first, and saving the 24 words, Lock Capy and Add a device come after, as one quiet
// card at the top of the room list (rooms/parts/NudgeCard.tsx) that a person can put off or turn
// away. These are the rules alone, pure, so Node tests them: where each card stands is a record
// per identity, { since, devices, words, lock, device }, where `since` is when the path started on
// this phone (a new identity, a restore, a link) and each of words, lock and device is
// { state: 'new' | 'later' | 'never' | 'done', until, first } (`until`: when a Later is over;
// `first`: when it was first put off). src/store/reminders.ts keeps the records in this phone's
// settings; nothing of them goes to the worker, the account or any peer, and no word is in them.
export const DAY = 24 * 60 * 60 * 1000
export const FIRST_LATER = 7 * DAY // the words' first Later
export const LATER = 30 * DAY // every Later after it, and the later cards'
export const SETTLE = 30 * DAY // put off this long, a card lets the next one come
export const QUIET_START = 3 * DAY // the later cards wait this long after the first run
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

// A record read from the settings file as the types it should be, or null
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

// The path starts: words 'new' (a new identity: the card comes with its first room), 'done' (the
// words were typed here: a restore, Recovery) or null (a linked phone, which has none)
export function startRecord(words: 'new' | 'done' | null, now: number): NudgeRecord {
  const record: NudgeRecord = { since: now, devices: null }
  if (words) record.words = { state: words, until: 0, first: null }
  return record
}

// Later: 7 days for the words' first, then 30
export function putOffEntry(record: NudgeRecord, kind: Kind, now: number): NudgeRecord {
  const before = record[kind]
  const again = Boolean(before?.first)
  const wait = kind === 'words' && !again ? FIRST_LATER : LATER
  return {
    ...record,
    [kind]: { state: 'later', until: now + wait, first: again && before ? before.first : now }
  }
}

// Don't remind me ('never'), or done
export function settleEntry(record: NudgeRecord, kind: Kind, state: 'never' | 'done'): NudgeRecord {
  return { ...record, [kind]: { ...(record[kind] || { until: 0, first: null }), state } }
}

// The account's devices, as the worker last listed them: a second device added while the words
// card is put off brings it back at once (now two devices depend on the one paper)
export function sawDevicesRecord(record: NudgeRecord, count: number, now: number): NudgeRecord {
  if (!Number.isFinite(count) || count < 1 || record.devices === count) return record
  const next: NudgeRecord = { ...record, devices: count }
  if (record.devices === 1 && count >= 2 && record.words?.state === 'later') {
    next.words = { ...record.words, until: now }
  }
  return next
}

// The card to show now, or null: 'save' or 'check' (the words), 'lock' or 'device'. One at a
// time, in that order, each once the one before is settled. checked: the three-word check passed;
// shown: the words showed in Settings; linked: no words here; lockSet: a lock is on (null until
// known: nothing about it then); devices: how many the account has, null until known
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

// Whether the words were never shown here, nor checked, on an identity whose path started here:
// what Log out warns of
export function neverShownOn(record: NudgeRecord | null, checked: boolean, shownAt: number | null) {
  return Boolean(record?.words) && !checked && shownAt === null
}
