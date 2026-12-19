// Photos, videos and files in the chat (7.2), as the desktop's views/chat/files.js does them.
// Sending: what the + menu, the camera or the GIFs tab picked goes to the worker one file after the
// other, by its path (the worker streams it off the phone's disk, as the docs' file sharing does:
// file-add, answered by file-progress and file-done), then one message shares them (add-files,
// answered by files-added); until the room has that message it shows as yours with how far the
// worker read them in ("Adding … 42%"). A file over BYTES.file (10 MB since 1.0.15) would be a big
// file (13.20), which is the desktop's: the phone doesn't send one. Showing: the worker gives each message's files their
// blob-server links (get-files → 'files'), and while a message is on screen it measures what this
// phone has of them (watch-files / unwatch-files → 'file-progress'), as the desktop's incoming.js.
import { Directory, File, Paths } from 'expo-file-system'
import * as bus from '../../../worker/bus'
import { getRoom } from '../../../store/rooms'
import { keyed } from './live'
import * as keptSends from './kept'
import type { Incoming } from './words'
import { onMoved, rebase } from '../../../lib/blobOrigin'
import { BYTES } from '../../../lib/limits'

export const MAX_FILE = BYTES.file // bytes: the worker's SEND_FILE (files.js), 10 MB since 1.0.15
export const MAX_FILES = 10 // files in one message

export type Picked = {
  uri: string // file:// on this phone
  name: string
  size: number
  type: string
  width?: number
  height?: number
  duration?: number // s, a video's
}

type Item = { picked: Picked; record: any }

export type Job = {
  ref: string
  roomId: string
  caption: string
  extras: Record<string, unknown>
  items: Item[]
  total: number
  sent: number
  speed: number | null
  steady: boolean
  state: 'sending' | 'sent' | 'failed'
  messageId: string | null
}

// roomId -> its sends, oldest first
export const jobs = keyed<Job[]>()
let running = false
const sharedListeners = new Set<(job: Job) => void>()

// fn(job): a send's files are in a message now (the GIFs tab remembers its GIFs)
export function onShared(fn: (job: Job) => void) {
  sharedListeners.add(fn)
  return () => {
    sharedListeners.delete(fn)
  }
}
let nextRef = 0

// The path the worker reads a picked file from
export function pathOf(uri: string) {
  const path = uri.replace(/^file:\/\//, '')
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

// Shares `picked` in the room with `caption` and the message's extras (a reply, mentions, a
// thread). The ones over MAX_FILE are left out (the composer said so before)
export function sendFiles(
  roomId: string,
  picked: Picked[],
  caption = '',
  extras: Record<string, unknown> = {}
) {
  const fit = picked.filter((file) => file.size <= MAX_FILE).slice(0, MAX_FILES)
  if (fit.length === 0) return false
  const job: Job = {
    ref: 'files-' + ++nextRef,
    roomId,
    caption,
    extras,
    items: fit.map((file) => ({ picked: file, record: null })),
    total: fit.reduce((sum, file) => sum + (file.size || 0), 0),
    sent: 0,
    speed: null,
    steady: false,
    state: 'sending',
    messageId: null
  }
  jobs.update(roomId, (list = []) => [...list, job])
  run()
  return true
}

function changed(job: Job) {
  jobs.update(job.roomId, (list = []) => list.map((other) => (other.ref === job.ref ? job : other)))
}

function sending() {
  for (const key of jobs.keys()) {
    const found = (jobs.get(key) || []).find((job) => job.state === 'sending')
    if (found) return found
  }
  return null
}

async function run() {
  if (running) return
  running = true
  for (let job = sending(); job; job = sending()) {
    try {
      // what the blind peers held before these files: they're followed until one holds them too
      // (0.0.4 item 9, lib/kept.ts)
      const base = await keptSends.baseline()
      const records = []
      for (const item of job.items) {
        item.record ||= await upload(job, item)
        records.push(item.record)
      }
      const added = answer('files-added', job.ref, 'add-files')
      bus.send({
        type: 'add-files',
        roomId: job.roomId,
        ref: job.ref,
        text: job.caption,
        files: records,
        ...job.extras
      })
      const message = await added
      if (typeof message.messageId === 'string') {
        keptSends.follow(job.roomId, message.messageId, { base, size: job.total, written: true })
      }
      job = { ...job, state: 'sent', messageId: message.messageId }
      for (const fn of [...sharedListeners]) fn(job)
    } catch {
      job = { ...job, state: 'failed' }
    }
    changed(job)
  }
  running = false
}

async function upload(job: Job, item: Item) {
  let before = 0
  for (const other of job.items) {
    if (other === item) break
    before += other.picked.size
  }
  const ref = job.ref + '-' + job.items.indexOf(item)
  const off = bus.on((message) => {
    if (message.type !== 'file-progress' || message.ref !== ref) return
    const current = (jobs.get(job.roomId) || []).find((other) => other.ref === job.ref)
    if (!current) return
    changed({
      ...current,
      sent: before + (Number(message.bytes) || 0),
      speed: Number.isFinite(message.speed) ? message.speed : null,
      steady: message.steady === true
    })
  })
  const source = named(item.picked)
  try {
    const done = answer('file-done', ref, 'file-add')
    bus.send({
      type: 'file-add',
      roomId: job.roomId,
      ref,
      path: source.path,
      draft: job.ref
    })
    return (await done).file
  } finally {
    off()
    source.done()
  }
}

// The worker names a shared file after the last part of its path (capy-worker's files.js), and a
// phone's pickers hand over a copy in the cache under a made-up name (DocumentPicker's and
// ImagePicker's UUIDs): the room showed "3d754e45-a5….txt". So a file whose path doesn't end in
// its own name goes to the worker from a folder of its own, under that name, and the copy is
// removed once the worker has read it (or gave up)
let copies = 0
export function named(picked: Picked): { path: string; done: () => void } {
  const path = pathOf(picked.uri)
  const name = cleanName(picked.name)
  if (!name || path.split('/').pop() === name) return { path, done: () => {} }
  try {
    const dir = new Directory(Paths.cache, 'capy-send', Date.now() + '-' + ++copies)
    dir.create({ intermediates: true })
    const copy = new File(dir, name)
    new File(picked.uri).copy(copy)
    const remove = () => {
      try {
        dir.delete()
      } catch {}
    }
    return { path: pathOf(copy.uri), done: remove }
  } catch {
    return { path, done: () => {} }
  }
}

// A name that is one part of a path: no slashes or control characters, not empty, not '.' or '..'
function cleanName(name: string) {
  const clean = String(name || '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\/\\\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 200)
  return clean === '.' || clean === '..' ? '' : clean
}

// The worker's answer with `ref`, or its error for `request`
function answer(type: string, ref: string, request: string): Promise<bus.Message> {
  return new Promise((resolve, reject) => {
    const off = bus.on((message) => {
      if (message.type === type && message.ref === ref) {
        off()
        resolve(message)
      } else if (message.type === 'error' && message.request === request) {
        off()
        reject(new Error(String(message.message)))
      }
    })
  })
}

export function retryJob(job: Job) {
  changed({ ...job, state: 'sending' })
  run()
}

export function removeJob(job: Job) {
  jobs.update(job.roomId, (list = []) => list.filter((other) => other.ref !== job.ref))
}

// A room's sends that aren't in its history yet: those of its chat, or of one thread
export function jobsOf(roomId: string, thread: string | null = null) {
  const room = getRoom(roomId)
  const list = jobs.get(roomId) || []
  const left = list.filter((job) => !(job.state === 'sent' && room?.known.has(job.messageId!)))
  if (left.length !== list.length) setTimeout(() => jobs.set(roomId, left), 0)
  return left.filter((job) =>
    thread === null ? !job.extras.thread || job.extras.also === true : job.extras.thread === thread
  )
}

// ---- Showing a message's files

export type FilesState = {
  links: (string | null)[] | null
  asked: boolean
  status: Incoming | null
  tries: number
}

// roomId/messageId -> what the worker said of that message's files (or recording)
export const shown = keyed<FilesState>()

const keyOf = (roomId: string, messageId: string) => roomId + '/' + messageId

export function useFiles(roomId: string, messageId: string) {
  return shown.use(keyOf(roomId, messageId))
}

// The links of a message's files, asked once
export function askLinks(roomId: string, messageId: string) {
  const key = keyOf(roomId, messageId)
  const state = shown.get(key)
  if (state?.asked) return
  shown.set(key, { links: null, status: null, tries: 0, ...state, asked: true })
  bus.send({ type: 'get-files', roomId, messageId })
}

export function statusOf(roomId: string, messageId: string) {
  return shown.get(keyOf(roomId, messageId))?.status ?? null
}

// Try again, after the worker said it couldn't download them
export function retryFiles(roomId: string, messageId: string) {
  shown.update(keyOf(roomId, messageId), (state) => ({
    links: null,
    asked: false,
    ...state,
    tries: (state?.tries || 0) + 1,
    status: state?.status ? { ...state.status, state: 'waiting' } : null
  }))
  bus.send({ type: 'retry-files', roomId, messageId })
}

// Download, on a message's card (1.0.12, 16s: Download automatically is off, or a clip past the
// minute's): its attachments come now. The worker answers files-asked, and the links are asked again
export function downloadFiles(roomId: string, messageId: string) {
  shown.update(keyOf(roomId, messageId), (state) => ({
    links: null,
    asked: false,
    tries: 0,
    ...state,
    status: state?.status ? { ...state.status, state: 'waiting' } : null
  }))
  bus.send({ type: 'download-files', roomId, messageId })
}

// ---- What is on screen: the worker downloads and measures only what someone looks at

const watching = new Map<string, Set<string>>() // roomId -> message ids watched

// The messages with files or a recording now on screen in a room (the list's viewable items)
export function setOnScreen(roomId: string, ids: string[]) {
  const before = watching.get(roomId) || new Set<string>()
  const now = new Set(ids)
  for (const id of now) {
    if (!before.has(id)) bus.send({ type: 'watch-files', roomId, messageId: id })
  }
  for (const id of before) {
    if (!now.has(id)) bus.send({ type: 'unwatch-files', roomId, messageId: id })
  }
  watching.set(roomId, now)
}

// A clip that ended while on screen: it has pieces to measure now
export function rewatch(roomId: string, messageId: string) {
  if (watching.get(roomId)?.has(messageId)) {
    bus.send({ type: 'watch-files', roomId, messageId })
  }
}

// ---- Saving a file: its bytes from the blob server into the phone's cache, then the share sheet
// (spec §7: "Files: share sheet / Files app"); nothing opens it
export function saveToCache(link: string, name: string) {
  const safe = String(name || 'file')
    .replace(/[/\\:*?"<>|\u0000-\u001f]+/g, '_')
    .slice(0, 120)
  // a folder of its own, so the share sheet (and the app it goes to) gets the file's own name
  const dir = new Directory(Paths.cache, 'capy-save', String(Date.now()))
  dir.create({ intermediates: true, idempotent: true })
  return File.downloadFileAsync(link, new File(dir, safe || 'file'), { idempotent: true })
}

let wired = false
export function wire() {
  if (wired) return
  wired = true
  // the blob server listens somewhere else since Capy came back: the links held move with it
  onMoved((from, to) => {
    for (const key of shown.keys()) {
      const state = shown.get(key)
      if (!state?.links) continue
      shown.set(key, { ...state, links: state.links.map((link) => rebase(link, from, to)) })
    }
  })
  bus.on((message) => {
    switch (message.type) {
      case 'files': {
        if (typeof message.roomId !== 'string' || typeof message.messageId !== 'string') return
        if (!Array.isArray(message.files)) return
        const key = keyOf(message.roomId, message.messageId)
        shown.update(key, (state) => ({
          asked: true,
          status: null,
          tries: 0,
          ...state,
          links: message.files.map((file: any) =>
            typeof file?.link === 'string' ? file.link : null
          )
        }))
        break
      }
      case 'file-progress': {
        // an upload's (it has a ref) is the sends'; this is what the phone has of a message's
        if (message.ref || typeof message.messageId !== 'string') return
        const { type: _type, roomId, messageId, ...status } = message
        shown.update(keyOf(roomId, messageId), (state) => ({
          links: null,
          asked: false,
          tries: 0,
          ...state,
          status
        }))
        break
      }
      case 'error': {
        // errors don't say which message: the room's views still waiting are asked again
        if (message.request !== 'get-files' || typeof message.roomId !== 'string') return
        for (const key of shown.keys()) {
          if (!key.startsWith(message.roomId + '/')) continue
          const state = shown.get(key)
          if (state && !state.links) shown.set(key, { ...state, asked: false })
        }
        break
      }
      case 'files-asked':
      case 'files-restored': {
        const key = keyOf(message.roomId, message.messageId)
        shown.update(key, (state) => ({
          status: null,
          tries: 0,
          ...state,
          links: null,
          asked: false
        }))
        break
      }
      case 'identity': {
        if (message.state !== 'ready') {
          jobs.clear()
          shown.clear()
          watching.clear()
        }
        break
      }
    }
  })
}
