// The pure side of a call's shared notes (11.7), the desktop's renderer/js/views/call/
// note-model.js: a document of blocks that everyone in the call edits together. A block is
// { id, kind, text, done, owner, task, pos, deleted, base, at, by } as the worker sends it
// (workers/lib/account.js getNote): `by` the identity that wrote this version of it, `at` when,
// `base` the `at` of the version its writer was looking at.
//
// How two people typing in the same block are kept from losing words (the desktop's rule):
//  1. While someone types in a block, their app tells the others over presence; the others' apps
//     lock that block for LOCK_FOR after the last word.
//  2. If two start in the same moment, the smaller identity key keeps the block and the other's
//     words move into a new line right below (`yields`).
//  3. When two edits of one block still crossed, the room keeps the newer one and the app of the
//     one that lost puts their words in a new line (`lostEdit`).

export type Kind = 'heading' | 'text' | 'bullet' | 'check'
export type Block = {
  id: string
  kind: Kind
  text: string
  done: boolean
  owner: string
  task: string
  pos: string
  deleted: boolean
  base: number
  at: number
  by: string
}

export const KINDS: Kind[] = ['heading', 'text', 'bullet', 'check']
export const MAX_TEXT = 500
export const MAX_BLOCKS = 200
export const LOCK_FOR = 6000
export const SAVE_AFTER = 800
export const DRAFT_EVERY = 150

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz'

// A place between two others, as the worker's rules.noteBetween; null when the gap is used up
export function between(before: string | null, after: string | null) {
  const low = before || ''
  const append = typeof after !== 'string'
  let bounded = !append
  let out = ''
  for (let i = 0; i < 24; i++) {
    const a = i < low.length ? DIGITS.indexOf(low[i]) : 0
    const b = bounded
      ? i < (after as string).length
        ? DIGITS.indexOf((after as string)[i])
        : 0
      : 36
    if (b - a > 1) return out + DIGITS[append ? a + 1 : (a + b) >> 1]
    out += DIGITS[a]
    if (b > a) bounded = false
  }
  return null
}

// `count` places in order, none ending in 0 (as rules.noteSpread)
export function spread(count: number) {
  const places: string[] = []
  for (let i = 0; i < count; i++) places.push((i * 1296 + 1314).toString(36).padStart(4, '0'))
  return places
}

// The blocks to show: not removed, by place (then id, so every device agrees)
export function lines<B extends { deleted?: boolean; pos: string; id: string }>(blocks: B[]) {
  return [...blocks]
    .filter((block) => !block.deleted)
    .sort((a, b) => (a.pos < b.pos ? -1 : a.pos > b.pos ? 1 : a.id < b.id ? -1 : 1))
}

export function afterIndex(
  list: { pos: string; id: string }[],
  block: { pos: string; id: string } | null
) {
  if (!block) return 0
  return list.filter(
    (item) => item.pos < block.pos || (item.pos === block.pos && item.id <= block.id)
  ).length
}

export function placeAfter(
  list: { pos: string; id: string }[],
  block: { pos: string; id: string } | null
) {
  const at = afterIndex(list, block)
  return between(at === 0 ? null : list[at - 1].pos, list[at]?.pos ?? null)
}

export function covers(block: Record<string, any>, fields: Record<string, any>) {
  return Object.keys(fields).every((key) => block[key] === fields[key])
}

// '# ' a heading, '- ' or '* ' a bullet, '[] ' or '[ ] ' a checkbox
export function shortcut(text: string): { kind: Kind; text: string } | null {
  const match = /^(#{1,3} |[-*] |\[ ?\] )/.exec(text)
  if (!match) return null
  const mark = match[1]
  const kind: Kind = mark[0] === '#' ? 'heading' : mark[0] === '[' ? 'check' : 'bullet'
  return { kind, text: text.slice(mark.length) }
}

export function mentionAt(text: string, caret: number) {
  const head = text.slice(0, caret)
  const match = /(?:^|\s)@([^\s@]{0,24})$/.exec(head)
  return match ? { start: head.length - match[1].length - 1, query: match[1] } : null
}

export function peopleFor<P extends { name?: string | null; tag?: string }>(
  people: P[],
  query: string
) {
  const wanted = query.toLowerCase()
  const nameOf = (person: P) => (person.name || '').toLowerCase()
  return people
    .filter(
      (person) => !wanted || nameOf(person).includes(wanted) || person.tag?.startsWith(wanted)
    )
    .sort((a, b) => {
      const starts = (person: P) =>
        nameOf(person).startsWith(wanted) || person.tag?.startsWith(wanted) ? 0 : 1
      const shownAs = (person: P) => (person.name || person.tag || '').toLowerCase()
      return starts(a) - starts(b) || shownAs(a).localeCompare(shownAs(b))
    })
}

export function ownerKept(
  text: string,
  owner: string,
  people: { key: string; name?: string | null }[]
) {
  if (!owner) return ''
  const person = people.find((item) => item.key === owner)
  return person?.name && text.includes('@' + person.name) ? owner : ''
}

// ---- Who is typing where (presence)

export type Draft = { id: string; text: string; until: number }

export function takeDraft(
  drafts: Map<string, Draft>,
  from: string,
  note: { id: string; text: string } | null,
  now: number
) {
  if (note === null) drafts.delete(from)
  else drafts.set(from, { id: note.id, text: note.text, until: now + LOCK_FOR })
}

export function holder(drafts: Map<string, Draft>, id: string, now: number) {
  let best: { from: string; text: string } | null = null
  for (const [from, draft] of drafts) {
    if (draft.id !== id || draft.until <= now) continue
    if (best === null || from < best.from) best = { from, text: draft.text }
  }
  return best
}

export function yields(me: string, other: string) {
  return other < me
}

// ---- A write that crossed another

export type Written = { text: string; base: number; at: number | null }

export function lostEdit(mine: Written | undefined, block: Block, me: string) {
  if (!mine || block.by === me || block.text === mine.text) return false
  if (mine.at !== null) return block.at >= mine.at && block.base < mine.at
  return block.base <= mine.base
}

export function seenBySomeone(mine: Written | undefined, block: Block, me: string) {
  if (!mine || block.by === me) return false
  return mine.at !== null ? block.base >= mine.at : block.base > mine.base
}

// The document as plain text, to copy or save
export function plainText(
  blocks: Block[],
  nameOf: (key: string) => string,
  doneOf: (block: Block) => boolean = (block) => block.done
) {
  return lines(blocks)
    .map((block) => {
      if (block.kind === 'heading') return '# ' + block.text
      if (block.kind === 'bullet') return '- ' + block.text
      if (block.kind === 'check') {
        const owner =
          block.owner && !block.text.includes('@') ? ' (' + nameOf(block.owner) + ')' : ''
        return (doneOf(block) ? '[x] ' : '[ ] ') + block.text + owner
      }
      return block.text
    })
    .join('\n')
}

// ---- Templates, one per kind of meeting

export const TEMPLATE_IDS = ['daily', 'one-on-one', 'planning', 'interview', 'retro'] as const

export function templateFor(meetingTemplate: unknown) {
  const map: Record<string, string> = {
    standup: 'daily',
    'one-on-one': 'one-on-one',
    interview: 'interview'
  }
  return (typeof meetingTemplate === 'string' && map[meetingTemplate]) || null
}

type Seed = { kind: Kind; text: string }
export function templates(t: (text: string) => string) {
  const h = (text: string): Seed => ({ kind: 'heading', text })
  const b = (): Seed => ({ kind: 'bullet', text: '' })
  const c = (): Seed => ({ kind: 'check', text: '' })
  return {
    daily: {
      label: t('Daily|meeting'),
      hint: t('Yesterday, today, blockers'),
      blocks: [h(t('Yesterday')), b(), h(t('Today')), b(), h(t('Blockers')), b()]
    },
    'one-on-one': {
      label: t('1:1'),
      hint: t('Topics, feedback, next steps'),
      blocks: [h(t('Topics')), b(), h(t('Feedback')), b(), h(t('Next steps')), c()]
    },
    planning: {
      label: t('Planning'),
      hint: t('Goal, scope, risks, next steps'),
      blocks: [h(t('Goal')), b(), h(t('Scope')), b(), h(t('Risks')), b(), h(t('Next steps')), c()]
    },
    interview: {
      label: t('Interview'),
      hint: t('Questions, strengths, concerns'),
      blocks: [
        h(t('Questions')),
        b(),
        h(t('Strengths')),
        b(),
        h(t('Concerns')),
        b(),
        h(t('Next steps')),
        c()
      ]
    },
    retro: {
      label: t('Retro'),
      hint: t('What went well, what to change'),
      blocks: [h(t('Went well')), b(), h(t('To improve')), b(), h(t('Actions')), c()]
    }
  } as Record<string, { label: string; hint: string; blocks: Seed[] }>
}

// The blocks that start a document from a template: the same ids on every device (`tpl-0`…)
export function startOps(blocks: Seed[]) {
  const places = spread(blocks.length)
  return blocks.map((block, i) => ({
    id: 'tpl-' + i,
    kind: block.kind,
    text: block.text,
    done: false,
    owner: '',
    task: '',
    pos: places[i],
    deleted: false,
    base: 0
  }))
}

// A new block id: nobody else picks the same (the room keeps the first copy of an id). The
// desktop draws 6 random bytes with crypto.getRandomValues; React Native's Hermes has it only with
// a polyfill, so Math.random's 6 base-36 pairs stand in (an id only has to differ from the others)
export function newId() {
  let out = 'b'
  for (let i = 0; i < 6; i++) {
    out += Math.floor(Math.random() * 256)
      .toString(36)
      .padStart(2, '0')
  }
  return out
}
