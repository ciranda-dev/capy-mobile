// A room's Files (13.21, the phone's M8; the desktop's chat/filesstate.js): the worker's tree, this
// device's downloads and the upload going in, per room, asked for over the bus and kept fresh by
// what the worker pushes (room-files-changed, file-transfers, room-files-progress). The screen
// draws this; every change is a worker request (capy-worker's account.js: getRoomFiles,
// checkRoomFiles, addRoomFiles, addFileVersion, addRoomFolder, renameRoomFile, moveRoomFile,
// deleteRoomFile, removeRoomFileHere, downloadRoomFile, controlDownload, saveRoomFile).
// Wording (the maintainer's rule): in peer to peer nothing is truly deleted. "Remove from this
// device" clears this phone's copy; "Remove from Files" takes it out of the room's Files for
// everyone and this phone stops sharing it; people who already downloaded it keep their copy.
import * as bus from '../../../worker/bus'
import { keyed } from '../../chat/lib/live'

export type FileNode = {
  id: string
  kind: 'file'
  name: string
  shownAs: string
  by: string
  at: number
  size: number
  type: string
  big: boolean
  version: string
  versions: number
  here: boolean
  removed: boolean
}

export type FolderNode = {
  id: string
  kind: 'folder'
  name: string
  shownAs: string
  by: string
  folders: FolderNode[]
  files: FileNode[]
  count: number
  size: number
}

export type Transfer = {
  version: string // '<id>@<version>'
  id: string
  from: string
  state: string // queued | waiting | downloading | checking | paused | done | failed
  relayed: boolean
  needsKey: boolean
  bytes: number
  total: number
  speed: number | null
  left: number | null
  sources: number
  error: string | null
}

export type Upload = {
  ref: string
  bytes: number
  total: number
  files: number
  count: number
  speed?: number | null
  left?: number | null
}

export type RoomFiles = {
  tree: FolderNode | null
  transfers: Transfer[]
  runs: boolean // the room's owner or an admin: removes anyone's
  upload: Upload | null
  failed: boolean // the tree couldn't come
}

export const files = keyed<RoomFiles>()

const EMPTY: RoomFiles = { tree: null, transfers: [], runs: false, upload: null, failed: false }

export function useRoomFiles(roomId: string) {
  return files.use(roomId) ?? EMPTY
}

// ---- reading what the worker says, as a type the screen can trust

const text = (value: unknown, max = 500) => (typeof value === 'string' ? value.slice(0, max) : '')
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

function fileOf(raw: any): FileNode | null {
  if (!raw || typeof raw !== 'object' || !text(raw.id)) return null
  const name = text(raw.name)
  return {
    id: text(raw.id),
    kind: 'file',
    name,
    shownAs: text(raw.shownAs) || name || '—',
    by: text(raw.by, 300),
    at: num(raw.at),
    size: Math.max(0, num(raw.size)),
    type: text(raw.type, 200),
    big: raw.big === true,
    version: typeof raw.version === 'string' ? raw.version : String(raw.version ?? ''),
    versions: Math.max(1, Math.floor(num(raw.versions)) || 1),
    here: raw.here === true,
    removed: raw.removed === true
  }
}

function folderOf(raw: any, depth = 0): FolderNode {
  const list = (value: unknown) => (Array.isArray(value) ? value : [])
  const name = text(raw?.name)
  return {
    id: text(raw?.id),
    kind: 'folder',
    name,
    shownAs: text(raw?.shownAs) || name,
    by: text(raw?.by, 300),
    folders:
      depth > 40
        ? []
        : list(raw?.folders)
            .map((one) => folderOf(one, depth + 1))
            .filter((f) => f.id),
    files: list(raw?.files)
      .map(fileOf)
      .filter((file): file is FileNode => !!file),
    count: Math.max(0, num(raw?.count)),
    size: Math.max(0, num(raw?.size))
  }
}

function transfersOf(list: unknown): Transfer[] {
  return (Array.isArray(list) ? list : [])
    .filter((one) => one && typeof one === 'object' && typeof one.version === 'string')
    .map((one: any) => ({
      version: one.version,
      id: text(one.id),
      from: text(one.from, 300),
      state: text(one.state, 40),
      relayed: one.relayed === true,
      needsKey: one.needsKey === true,
      bytes: Math.max(0, num(one.bytes)),
      total: Math.max(0, num(one.total)),
      speed: Number.isFinite(one.speed) ? one.speed : null,
      left: Number.isFinite(one.left) ? one.left : null,
      sources: Math.max(0, Math.floor(num(one.sources))),
      error: typeof one.error === 'string' ? one.error.slice(0, 200) : null
    }))
}

// ---- asking

export function askFiles(roomId: string) {
  bus.send({ type: 'get-room-files', roomId })
}

let nextRef = 0
export function refOf(kind: string) {
  return kind + '-' + Date.now() + '-' + ++nextRef
}

// A request whose answer carries `ref`: resolves with it, rejects with the worker's sentence
export function ask(message: Record<string, unknown>, answer: string): Promise<bus.Message> {
  const ref = refOf(String(message.type))
  return new Promise((resolve, reject) => {
    const off = bus.on((reply) => {
      if (reply.type === answer && reply.ref === ref) {
        off()
        resolve(reply)
      } else if (reply.type === 'error' && reply.request === message.type) {
        off()
        reject(new Error(String(reply.message || '')))
      }
    })
    bus.send({ ...message, type: String(message.type), ref })
  })
}

// A command the worker answers only when it fails: rejects with its sentence
export function command(message: Record<string, unknown>) {
  return bus.command(message as any)
}

// ---- the tree

export function folderIn(tree: FolderNode | null, id: string): FolderNode | null {
  if (!tree) return null
  if (!id) return tree
  for (const folder of tree.folders) {
    if (folder.id === id) return folder
    const found = folderIn(folder, id)
    if (found) return found
  }
  return null
}

// The folders from the top to `id` (the crumbs), the top not included
export function pathTo(tree: FolderNode | null, id: string): FolderNode[] {
  if (!tree || !id) return []
  for (const folder of tree.folders) {
    if (folder.id === id) return [folder]
    const below = pathTo(folder, id)
    if (below.length) return [folder, ...below]
  }
  return []
}

// Every folder with its path's names, the top first (a move's choices); `skip` and what is
// inside it are left out (a folder can't go inside itself)
export function allFolders(tree: FolderNode | null, skip = ''): { id: string; names: string[] }[] {
  const out: { id: string; names: string[] }[] = []
  const walk = (folder: FolderNode, names: string[]) => {
    for (const child of folder.folders) {
      if (child.id === skip) continue
      const path = [...names, child.shownAs]
      out.push({ id: child.id, names: path })
      walk(child, path)
    }
  }
  if (tree) walk(tree, [])
  return out
}

// Where a file or a folder sits now ('' for the top)
export function parentOf(tree: FolderNode | null, id: string): string {
  const walk = (folder: FolderNode): string | null => {
    if (folder.files.some((file) => file.id === id)) return folder.id
    if (folder.folders.some((child) => child.id === id)) return folder.id
    for (const child of folder.folders) {
      const found = walk(child)
      if (found !== null) return found
    }
    return null
  }
  return tree ? (walk(tree) ?? '') : ''
}

// ---- a file's state on this phone (the desktop's fileState)

const STATES: Record<string, string> = {
  queued: 'waiting',
  waiting: 'waiting',
  downloading: 'downloading',
  checking: 'downloading',
  paused: 'paused',
  done: 'downloaded',
  failed: 'failed'
}

export function stateOf(file: FileNode, transfers: Transfer[]) {
  const here = file.here ? 'downloaded' : 'available'
  const transfer = transfers.find((one) => one.version === file.id + '@' + file.version) || null
  if (transfer) return { state: STATES[transfer.state] ?? here, transfer }
  return { state: here, transfer: null }
}

// ---- listening

let wired = false
export function wire() {
  if (wired) return
  wired = true
  bus.on((message) => {
    const roomId = typeof message.roomId === 'string' ? message.roomId : ''
    switch (message.type) {
      case 'room-files':
        files.update(roomId, (now) => ({
          ...(now ?? EMPTY),
          tree: folderOf(message.tree || {}),
          transfers: transfersOf(message.transfers),
          runs: message.runs === true,
          failed: false
        }))
        break
      case 'room-files-changed':
        if (files.has(roomId)) askFiles(roomId)
        break
      case 'file-transfers':
        files.update(roomId, (now) => ({
          ...(now ?? EMPTY),
          transfers: transfersOf(message.transfers)
        }))
        break
      case 'room-files-progress':
        files.update(roomId, (now) => ({
          ...(now ?? EMPTY),
          upload:
            num(message.files) >= num(message.count) && num(message.count) > 0
              ? null
              : {
                  ref: text(message.ref, 100),
                  bytes: num(message.bytes),
                  total: num(message.total),
                  files: num(message.files),
                  count: num(message.count),
                  speed: Number.isFinite(message.speed) ? message.speed : null,
                  left: Number.isFinite(message.left) ? message.left : null
                }
        }))
        break
      case 'room-files-added':
        files.update(roomId, (now) => ({ ...(now ?? EMPTY), upload: null }))
        askFiles(roomId)
        break
      case 'error':
        if (message.request === 'get-room-files' && roomId) {
          files.update(roomId, (now) => ({ ...(now ?? EMPTY), failed: true }))
        }
        if (message.request === 'add-room-files' && roomId) {
          files.update(roomId, (now) => ({ ...(now ?? EMPTY), upload: null }))
        }
        break
      case 'identity':
        if (message.state !== 'ready') files.clear()
        break
    }
  })
}
