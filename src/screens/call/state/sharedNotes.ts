// A call's shared notes (11.7), the desktop's renderer/js/views/call/shared-notes.js without its
// DOM: one document of that meeting that everyone in the call edits together (heading, text,
// bullet and checkbox lines). What you type goes to the others over presence as you type
// ('note-live'), and into the room as a signed record of the line once you pause ('note-save'); a
// checkbox becomes one of the room's tasks with a tap ('note-task'), and an @name makes that
// person its owner. lib/noteModel.ts says how two people in one line are kept from losing words.
// The Notes tab draws it (panel/NotesTab.tsx); the call's notes (D2) read it read-only.
import * as bus from '../../../worker/bus'
import { getMe } from '../../../store/me'
import { getRoom } from '../../../store/rooms'
import { t } from '../../../i18n'
import * as model from '../lib/noteModel'
import { createSignal } from './store'
import { toast } from './toast'
import { who, nameOf } from './calls'

const MAX_OPS = 50 // blocks in one save (the worker's MAX_NOTE_OPS)
const IDLE = 4000 // ms without a word before the others are told you left the line

export type Line = model.Block & {
  lock: { from: string; text: string } | null // someone else is typing in it
  shownText: string
  doneNow: boolean // a checkbox's done, its task's when it has one
}

export type NotesDoc = ReturnType<typeof createNotesDoc>

export function createNotesDoc({
  roomId,
  callId,
  readOnly = false,
  suggested = null
}: {
  roomId: string
  callId: string
  readOnly?: boolean
  suggested?: (() => string | null) | string | null
}) {
  const me = getMe()?.key || ''
  const records = new Map<string, model.Block>()
  const overlay = new Map<string, { fields: Partial<model.Block>; dirty: boolean }>()
  const mine = new Map<string, model.Written>()
  const bases = new Map<string, number>()
  const waiting = new Set<string>()
  const drafts = new Map<string, model.Draft>()
  const taskDone = new Map<string, boolean>()
  const typing = {
    timer: null as ReturnType<typeof setTimeout> | null,
    idle: null as ReturnType<typeof setTimeout> | null,
    id: null as string | null,
    text: ''
  }
  const signal = createSignal()
  let loaded = false
  let started = false
  let edited = false
  let failedText = ''
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  let expiry: ReturnType<typeof setTimeout> | null = null
  let active: string | null = null
  let destroyed = false
  let activity = false // someone else wrote while the tab was out of sight
  let watching = false // the Notes tab is on screen

  const off = bus.on((message) => {
    if (message.roomId !== roomId) return
    if (message.type === 'note' && message.callId === callId) take(message.blocks || [])
    else if (message.type === 'note-live' && message.boardId === callId) {
      heard(message.from, message.note)
    } else if (message.type === 'tasks' && !message.open) {
      for (const task of message.tasks || []) taskDone.set(task.id, task.done)
      signal.changed()
    } else if (message.type === 'error') {
      if (message.request === 'note-save' && !readOnly) failed(message.message)
      if (message.request === 'note-task') toast(t(message.message))
    }
  })
  bus.send({ type: 'watch-note', roomId, callId })
  bus.send({ type: 'get-note', roomId, callId })
  bus.send({ type: 'get-tasks', roomId })

  function people() {
    const room = getRoom(roomId)
    const list = room ? [...room.members.values()] : []
    const self = getMe()
    if (self && !list.some((person) => person.key === self.key)) {
      list.push({ key: self.key, tag: self.tag, name: self.name, look: self.look, me: true } as any)
    }
    return list.filter((person) => !person.left)
  }

  // ---- What the room says

  function take(blocks: model.Block[]) {
    let others = false
    for (const block of blocks) {
      if (!block || typeof block.id !== 'string') continue
      const old = records.get(block.id)
      records.set(block.id, block)
      waiting.delete(block.id)
      if (old && old.at === block.at && old.by === block.by) continue
      if (block.by !== me) others = true
      settle(block)
    }
    const first = !loaded
    loaded = true
    for (const [from, draft] of drafts) {
      const block = records.get(draft.id)
      if (block && block.by === from && block.text === draft.text) drafts.delete(from)
    }
    if (first && !readOnly) begin()
    else if (others && !watching) activity = true
    if ([...overlay.values()].some((entry) => entry.dirty)) flushLater(0)
    signal.changed()
  }

  function settle(block: model.Block) {
    const entry = overlay.get(block.id)
    const written = mine.get(block.id)
    if (block.by === me) {
      if (written && written.at === null && block.text === written.text) written.at = block.at
    } else if (written) {
      if (model.lostEdit(written, block, me)) rescue(block, written)
      else if (model.seenBySomeone(written, block, me)) mine.delete(block.id)
    }
    if (entry && !entry.dirty && (block.by !== me || model.covers(block, entry.fields))) {
      overlay.delete(block.id)
    }
    if (block.by === me || !entry?.dirty) bases.set(block.id, block.at)
  }

  function rescue(block: model.Block, written: model.Written) {
    mine.delete(block.id)
    if (written.text.trim() === '') return
    const kind = block.kind === 'heading' ? 'text' : block.kind
    if (add({ after: block, kind, text: written.text })) {
      toast(t('Your words were edited at the same time. They are kept in a new line.'))
    }
  }

  function shown(id: string): model.Block | null {
    const record = records.get(id)
    const entry = overlay.get(id)
    if (!record && !entry) return null
    return { ...(record || ({} as model.Block)), ...(entry ? entry.fields : {}), id } as model.Block
  }

  function everything() {
    return [...new Set([...records.keys(), ...overlay.keys()])].map(
      (id) => shown(id) as model.Block
    )
  }

  function doneOf(block: model.Block) {
    return block.task && taskDone.has(block.task) ? !!taskDone.get(block.task) : !!block.done
  }

  // ---- Presence: who is typing where

  function heard(from: string, note: { id: string; text: string } | null) {
    if (typeof from !== 'string' || from === me) return
    if (note !== null && (typeof note !== 'object' || typeof note.id !== 'string')) return
    model.takeDraft(drafts, from, note, Date.now())
    if (note && active === note.id && typing.id === note.id && model.yields(me, from)) {
      give(note.id)
    }
    if (expiry) clearTimeout(expiry)
    expiry = drafts.size > 0 ? setTimeout(expire, 500) : null
    signal.changed()
  }

  function expire() {
    const now = Date.now()
    for (const [from, draft] of drafts) if (draft.until <= now) drafts.delete(from)
    expiry = drafts.size > 0 ? setTimeout(expire, 500) : null
    signal.changed()
  }

  function give(id: string) {
    const block = shown(id)
    if (!block) return
    overlay.delete(id)
    mine.delete(id)
    stopDraft()
    const kind = block.kind === 'heading' ? 'text' : block.kind
    if ((block.text ?? '').trim() !== '' && add({ after: block, kind, text: block.text })) {
      toast(t('Someone was typing here first. Your words are in a new line below.'))
    }
  }

  function sendDraft(id: string, text: string) {
    typing.id = id
    typing.text = text
    if (!typing.timer) {
      typing.timer = setTimeout(() => {
        typing.timer = null
        bus.send({ type: 'note-live', roomId, callId, note: { id: typing.id, text: typing.text } })
      }, model.DRAFT_EVERY)
    }
    if (typing.idle) clearTimeout(typing.idle)
    typing.idle = setTimeout(stopDraft, IDLE)
  }

  function stopDraft() {
    if (typing.timer) clearTimeout(typing.timer)
    if (typing.idle) clearTimeout(typing.idle)
    const was = typing.id
    typing.timer = typing.idle = null
    typing.id = null
    if (was !== null) bus.send({ type: 'note-live', roomId, callId, note: null })
  }

  // ---- What you change

  function edit(id: string, fields: Partial<model.Block>, { now = false } = {}) {
    let entry = overlay.get(id)
    if (!entry) overlay.set(id, (entry = { fields: {}, dirty: false }))
    Object.assign(entry.fields, fields)
    entry.dirty = true
    edited = true
    failedText = ''
    if (now) flush()
    else flushLater(model.SAVE_AFTER)
    signal.changed()
  }

  function flushLater(ms: number) {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => flush(), ms)
  }

  function flush(ref: string | null = null) {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = null
    const ops: any[] = []
    for (const [id, entry] of overlay) {
      if (!entry.dirty) continue
      const exists = records.has(id)
      if (!exists && waiting.has(id)) continue
      const block = shown(id) as model.Block
      const base = exists ? (bases.get(id) ?? records.get(id)!.at) : 0
      const text = block.deleted ? '' : (block.text ?? '')
      ops.push({
        id,
        kind: block.kind,
        text,
        done: block.kind === 'check' && !!block.done,
        owner: model.ownerKept(text, block.owner || '', people()),
        task: block.task || '',
        pos: block.pos,
        deleted: !!block.deleted,
        base
      })
      if (!exists) waiting.add(id)
      entry.dirty = false
      mine.set(id, { text, base, at: null })
    }
    for (let i = 0; i < ops.length; i += MAX_OPS) {
      const last = i + MAX_OPS >= ops.length
      bus.send({
        type: 'note-save',
        roomId,
        callId,
        ops: ops.slice(i, i + MAX_OPS),
        ...(ref && last ? { ref } : {})
      })
    }
    signal.changed()
    return ops.length > 0
  }

  function failed(message: string) {
    overlay.clear()
    waiting.clear()
    toast(t(message) + ' ' + t('Your last changes were not saved.'))
    failedText = t('Not saved')
    signal.changed()
  }

  // A new line after `after` (null: first). Returns its id, or null when the document is full
  function add({
    after = null,
    kind = 'text',
    text = ''
  }: {
    after?: model.Block | null
    kind?: model.Kind
    text?: string
  }) {
    const all = model.lines(everything())
    if (all.length >= model.MAX_BLOCKS) {
      toast(t('A note holds up to {max} lines', { max: model.MAX_BLOCKS }))
      return null
    }
    const id = model.newId()
    let pos = model.placeAfter(all, after)
    if (pos === null) {
      const places = model.spread(all.length + 1)
      const index = model.afterIndex(all, after)
      all.forEach((item, i) => edit(item.id, { pos: places[i < index ? i : i + 1] }))
      pos = places[index]
    }
    edit(id, { kind, text, done: false, owner: '', task: '', pos, deleted: false }, { now: true })
    return id
  }

  function begin() {
    if (records.size > 0 || overlay.size > 0 || started) return
    const wanted = typeof suggested === 'function' ? suggested() : suggested
    if (wanted && model.templates(t)[wanted]) startFrom(wanted)
  }

  function startFrom(template: string) {
    if (readOnly) return null
    started = true
    edited = true
    const seeds =
      template === 'blank'
        ? [{ kind: 'text' as const, text: '' }]
        : model.templates(t)[template].blocks
    const ops = model.startOps(seeds)
    for (const { id, base, ...fields } of ops) {
      overlay.set(id, { fields: fields as Partial<model.Block>, dirty: false })
      waiting.add(id)
      mine.set(id, { text: fields.text, base, at: null })
    }
    bus.send({ type: 'note-save', roomId, callId, ops })
    signal.changed()
    return ops.find((op) => op.kind !== 'heading')?.id ?? ops[0].id
  }

  function toggle(id: string) {
    const block = shown(id)
    if (!block || readOnly) return
    const done = !doneOf(block)
    edit(id, { done }, { now: true })
    if (block.task) {
      taskDone.set(block.task, done)
      bus.send({ type: 'set-task', roomId, task: { id: block.task, done } })
    }
  }

  function remove(id: string) {
    edit(id, { deleted: true, text: '' }, { now: true })
  }

  // The checkbox becomes a task of the room (8.4): what you changed is written first
  function makeTask(id: string) {
    const ask = () => bus.send({ type: 'note-task', roomId, callId, id })
    const ref = model.newId()
    if (!flush(ref)) {
      ask()
      return
    }
    bus
      .once((message) => message.type === 'note-saved' && message.ref === ref)
      .then(ask)
      .catch(() => {})
  }

  // What was typed in a line (the field's whole text)
  function typed(id: string, raw: string) {
    let value = raw.replace(/[\r\n]+/g, ' ')
    const block = shown(id)
    if (!block) return value
    const previous = block.text ?? ''
    const mark = block.kind === 'text' && previous.length <= 3 ? model.shortcut(value) : null
    const fields: Partial<model.Block> = {}
    if (mark) {
      value = mark.text
      fields.kind = mark.kind
    }
    fields.text = value
    const owner = model.ownerKept(value, block.owner || '', people())
    if (owner !== (block.owner || '')) fields.owner = owner
    edit(id, fields)
    sendDraft(id, value)
    return value
  }

  // Return pressed in a line: the next line, carrying what follows the caret; on an empty bullet
  // or checkbox it ends the list instead. Returns the id to put the caret in
  function enter(id: string, caret: number) {
    const block = shown(id)
    if (!block) return null
    const text = block.text ?? ''
    if (text.trim() === '' && (block.kind === 'bullet' || block.kind === 'check')) {
      edit(id, { kind: 'text', done: false }, { now: true })
      return id
    }
    const kind = block.kind === 'heading' ? 'text' : block.kind
    if (caret > 0 && caret < text.length) {
      edit(id, { text: text.slice(0, caret) }, { now: true })
      return add({ after: shown(id), kind, text: text.slice(caret) })
    }
    return add({ after: block, kind })
  }

  // Backspace in an empty line: a bullet, heading or checkbox goes back to text, then the line
  // goes. Returns the id of the line to go to, or null when nothing happened
  function backspace(id: string) {
    const block = shown(id)
    if (!block) return null
    if (block.kind !== 'text') {
      edit(id, { kind: 'text', done: false }, { now: true })
      return id
    }
    const all = model.lines(everything())
    if ((block.text ?? '') === '' && all.length > 1) {
      const at = all.findIndex((item) => item.id === id)
      const near = all[at - 1] || all[at + 1]
      remove(id)
      return near?.id ?? null
    }
    return null
  }

  // An @name picked: the name goes in the words; on a checkbox the person becomes its owner
  function mention(
    id: string,
    text: string,
    person: { key: string; name?: string | null; tag?: string }
  ) {
    const block = shown(id)
    if (!block || text.length > model.MAX_TEXT) return
    edit(id, { text, owner: block.kind === 'check' ? person.key : block.owner || '' })
    sendDraft(id, text)
  }

  function focus(id: string) {
    active = id
  }

  function blur(id: string) {
    if (active === id) active = null
    stopDraft()
    flush()
  }

  function lines(): Line[] {
    const now = Date.now()
    return model.lines(everything()).map((block) => {
      const lock = model.holder(drafts, block.id, now)
      const mineNow = active === block.id && overlay.get(block.id)?.dirty
      return {
        ...block,
        lock: lock && !mineNow ? lock : null,
        shownText: lock && !mineNow ? lock.text : (block.text ?? ''),
        doneNow: block.kind === 'check' && doneOf(block)
      }
    })
  }

  function status() {
    if (failedText) return failedText
    if (!loaded) return t('Opening the notes…')
    if ([...overlay.values()].some((entry) => entry.dirty) || waiting.size > 0) return t('Saving…')
    return edited ? t('All changes saved') : ''
  }

  return {
    roomId,
    callId,
    readOnly,
    signal,
    lines,
    status,
    loaded: () => loaded,
    empty: () => loaded && records.size === 0 && overlay.size === 0,
    people,
    who: (key: string) => who(roomId, key),
    typed,
    enter,
    backspace,
    mention,
    toggle,
    remove,
    makeTask,
    add: (after: model.Block | null, kind: model.Kind = 'text') => add({ after, kind }),
    setKind: (id: string, kind: model.Kind) => {
      const block = shown(id)
      if (block) edit(id, { kind, done: kind === 'check' && !!block.done }, { now: true })
    },
    startFrom,
    focus,
    blur,
    // The tab is on screen or not: what someone else wrote meanwhile lights its dot
    setWatching(on: boolean) {
      watching = on
      if (on) activity = false
      else {
        active = null
        stopDraft()
        flush()
      }
      signal.changed()
    },
    activity: () => activity,
    text: () => model.plainText(everything(), (key) => nameOf(roomId, key), doneOf),
    count: () => model.lines(everything()).length,
    destroy() {
      if (destroyed) return
      flush()
      destroyed = true
      stopDraft()
      if (expiry) clearTimeout(expiry)
      if (saveTimer) clearTimeout(saveTimer)
      off()
      bus.send({ type: 'unwatch-note', roomId, callId })
    }
  }
}

// ---- The call's own document, started as soon as its id is known (desktop call.js startNotes)

let live: NotesDoc | null = null
export const liveSignal = createSignal('live')
let suggestedOf: ((callId: string) => string | null) | null = null

// The agenda module says which meeting a call is, for the template its notes start from
export function setSuggested(fn: (callId: string) => string | null) {
  suggestedOf = fn
}

export function startNotesDoc(roomId: string, callId: string) {
  if (live?.callId === callId) return
  if (getRoom(roomId)?.secure) return // a secure room's call keeps no notes (6.3)
  stopNotesDoc()
  live = createNotesDoc({
    roomId,
    callId,
    suggested: () => model.templateFor(suggestedOf?.(callId) ?? null)
  })
  liveSignal.changed()
}

export function stopNotesDoc() {
  if (!live) return
  live.destroy()
  live = null
  liveSignal.changed()
}

export function liveNotes() {
  return live
}
