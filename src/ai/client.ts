// the worklet lives on globalThis so a Fast Refresh doesn't start a second engine on the same files
import FramedStream from 'framed-stream'
import b4a from 'b4a'
import { Paths } from 'expo-file-system'
import bundle from './qvac.bundle.js'
import { createWorklet, type AnyWorklet } from '../worker/worklet'

export type Frame = { t: string; [key: string]: any }
type Waiting = { resolve: (frame: Frame) => void; reject: (err: Error) => void }

type Held = {
  worklet: AnyWorklet | null
  pipe: FramedStream | null
  closing: Promise<void> | null
  dispatch: (frame: Frame) => void
}

const KEY = '__capyAiWorklet'
const held: Held = ((globalThis as any)[KEY] ??= {
  worklet: null,
  pipe: null,
  closing: null,
  dispatch: () => {}
})

const waiting = new Map<string, Waiting>()
const listeners = new Set<(frame: Frame) => void>()
let onStart: (() => void) | null = null
const CLOSE_WAIT = 15000

export function built() {
  return typeof bundle === 'string' && bundle.length > 0
}

export class AiError extends Error {
  cancelled = false
  noModel = false
  unavailable = false
  noRoom = false
  code: string | null = null
  models: string[] = []
}

function errorOf(message: string, flags: Partial<AiError> = {}) {
  return Object.assign(new AiError(message), flags)
}

let home: string | null = null

export function setHome(path: string | null) {
  home = path
}

export function homeDir() {
  return (
    home || decodeURIComponent(Paths.document.uri.replace(/^file:\/\//, '')).replace(/\/+$/, '')
  )
}

export function running() {
  return held.worklet !== null
}

export function start() {
  if (running()) return
  if (!built()) throw errorOf('The AI is not in this build', { unavailable: true })
  const worklet = createWorklet('ai')
  worklet.start('/qvac.bundle', bundle, [
    'react-native-bare-kit',
    'worker.js',
    JSON.stringify({ HOME_DIR: homeDir() })
  ])
  const pipe = new FramedStream(worklet.IPC)
  pipe.on('data', (data) => {
    let frame: Frame
    try {
      frame = JSON.parse(b4a.toString(data))
    } catch {
      return
    }
    if (frame === null || typeof frame !== 'object') return
    held.dispatch(frame)
  })
  pipe.on('error', (err) => console.error('ai worklet pipe:', err?.message))
  held.worklet = worklet
  held.pipe = pipe
  onStart?.()
}

export function onStarted(fn: () => void) {
  onStart = fn
}

export function send(frame: Frame | string) {
  start()
  held.pipe?.write(typeof frame === 'string' ? frame : JSON.stringify(frame))
}

export function ask(key: string, frame: Frame): Promise<Frame> {
  return new Promise((resolve, reject) => {
    const before = waiting.get(key)
    waiting.set(key, {
      resolve: (value) => {
        before?.resolve(value)
        resolve(value)
      },
      reject: (err) => {
        before?.reject(err)
        reject(err)
      }
    })
    try {
      send(frame)
    } catch (err) {
      waiting.delete(key)
      reject(err)
    }
  })
}

export function settle(key: string, frame: Frame) {
  const entry = waiting.get(key)
  if (!entry) return
  waiting.delete(key)
  entry.resolve(frame)
}

export function fail(
  key: string,
  message: string,
  cancelled = false,
  flags: Partial<AiError> = {}
) {
  const entry = waiting.get(key)
  if (!entry) return
  waiting.delete(key)
  entry.reject(errorOf(message, { ...flags, cancelled }))
}

export function pendingKeys() {
  return [...waiting.keys()]
}

export function pending() {
  return waiting.size
}

export function on(fn: (frame: Frame) => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

held.dispatch = (frame) => {
  for (const fn of [...listeners]) {
    try {
      fn(frame)
    } catch (err) {
      console.error('ai frame', frame.t, err)
    }
  }
}

export function stop(): Promise<void> {
  if (!running()) return Promise.resolve()
  if (held.closing) return held.closing
  const worklet = held.worklet as AnyWorklet
  held.closing = new Promise<void>((resolve) => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const off = on((frame) => {
      if (frame.t !== 'closed') return
      done(true)
    })
    function done(closed: boolean) {
      off()
      if (timer) clearTimeout(timer)
      held.closing = null
      if (closed) {
        held.pipe?.destroy()
        held.pipe = null
        held.worklet = null
        worklet.terminate()
        for (const [key, entry] of [...waiting]) {
          waiting.delete(key)
          entry.reject(errorOf('The AI stopped'))
        }
      }
      resolve()
    }
    timer = setTimeout(() => {
      console.error('ai worklet: no answer to shutdown, left running')
      done(false)
    }, CLOSE_WAIT)
    held.pipe?.write('pear:shutdown')
  })
  return held.closing
}
