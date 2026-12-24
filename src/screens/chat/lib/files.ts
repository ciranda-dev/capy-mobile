import { Directory, File, Paths } from 'expo-file-system'
import * as bus from '../../../worker/bus'
import { getRoom } from '../../../store/rooms'
import { keyed } from './live'
import * as keptSends from './kept'
import type { Incoming } from './words'
import { onMoved, rebase } from '../../../lib/blobOrigin'
import { BYTES } from '../../../lib/limits'

export const MAX_FILE = BYTES.file
export const MAX_FILES = 10

export type Picked = {
  uri: string
  name: string
  size: number
  type: string
  width?: number
  height?: number
  duration?: number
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

export const jobs = keyed<Job[]>()
let running = false
const sharedListeners = new Set<(job: Job) => void>()

export function onShared(fn: (job: Job) => void) {
  sharedListeners.add(fn)
  return () => {
    sharedListeners.delete(fn)
  }
}
let nextRef = 0

export function pathOf(uri: string) {
  const path = uri.replace(/^file:\/\//, '')
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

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

// pickers hand over copies under UUID names, so a file goes to the worker from a folder under its own name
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

function cleanName(name: string) {
  const clean = String(name || '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\/\\\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 200)
  return clean === '.' || clean === '..' ? '' : clean
}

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

export function jobsOf(roomId: string, thread: string | null = null) {
  const room = getRoom(roomId)
  const list = jobs.get(roomId) || []
  const landed = (job: Job) => job.state === 'sent' && !!room?.known.has(job.messageId!)
  const left = list.filter((job) => !landed(job))
  if (left.length !== list.length) {
    setTimeout(() => {
      const now = jobs.get(roomId) || []
      const kept = now.filter((job) => !landed(job))
      if (kept.length !== now.length) jobs.set(roomId, kept)
    }, 0)
  }
  return left.filter((job) =>
    thread === null ? !job.extras.thread || job.extras.also === true : job.extras.thread === thread
  )
}

export type FilesState = {
  links: (string | null)[] | null
  asked: boolean
  status: Incoming | null
  tries: number
}

export const shown = keyed<FilesState>()

const keyOf = (roomId: string, messageId: string) => roomId + '/' + messageId

export function useFiles(roomId: string, messageId: string) {
  return shown.use(keyOf(roomId, messageId))
}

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

const watching = new Map<string, Set<string>>()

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

export function rewatch(roomId: string, messageId: string) {
  if (watching.get(roomId)?.has(messageId)) {
    bus.send({ type: 'watch-files', roomId, messageId })
  }
}

export function saveToCache(link: string, name: string) {
  const safe = String(name || 'file')
    .replace(/[/\\:*?"<>|\u0000-\u001f]+/g, '_')
    .slice(0, 120)
  const dir = new Directory(Paths.cache, 'capy-save', String(Date.now()))
  dir.create({ intermediates: true, idempotent: true })
  return File.downloadFileAsync(link, new File(dir, safe || 'file'), { idempotent: true })
}

let wired = false
export function wire() {
  if (wired) return
  wired = true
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
