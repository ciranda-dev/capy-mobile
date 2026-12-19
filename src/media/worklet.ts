// The codec worklet (src/media/worklet/index.js): a second Bare worklet (src/worker/worklet.ts,
// its pipe handled off the JavaScript thread), started the first time media needs it, as the Bare
// Kit docs start one from a bare-pack bundle (worklet.start('/media.bundle', bundle)). Frames on
// its IPC are FramedStream frames of [u32 header length][header JSON][payload]; a request carries
// an id and its answer `re`.
import FramedStream from 'framed-stream'
import b4a from 'b4a'
import { Platform } from 'react-native'
import { Paths } from 'expo-file-system'
import * as perf from '../lib/perf'
import { createWorklet, type AnyWorklet } from '../worker/worklet'

export type Header = { type?: string; re?: number; error?: string; [key: string]: any }
type Listener = (header: Header, payload: Uint8Array) => void

let bundle: string | null = null
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  bundle = require('./worklet.bundle.js') as string
} catch {
  bundle = null
}

let pipe: FramedStream | null = null
let worklet: AnyWorklet | null = null
let nextId = 1
const waiting = new Map<number, { resolve: (value: any) => void; reject: (err: Error) => void }>()
const listeners = new Map<string, Set<Listener>>()

export function hasWorklet() {
  return typeof bundle === 'string' && bundle.length > 0
}

function start() {
  if (pipe) return pipe
  if (!hasWorklet()) throw new Error('No codec worklet in this build')
  // An id of its own: a reloaded app's new worklet ends the one before. A worklet that falls behind
  // (a burst) drops whole frames past 8 MB rather than queue the camera's for ever
  const started = perf.sync('media worklet start', () => {
    const made = createWorklet('capy-media', { dropAbove: 8 * 1024 * 1024 })
    made.start('/media.bundle', bundle!, [])
    return made
  })
  worklet = started
  const framed = new FramedStream(started.IPC)
  framed.on('data', (data: Uint8Array) => receive(data))
  framed.on('error', (err: Error) => console.error('media worklet pipe:', err))
  pipe = framed
  let cache = ''
  try {
    cache = Paths.cache.uri
  } catch {}
  request({ type: 'hello', cache, os: Platform.OS }).catch((err) =>
    console.error('media worklet hello:', err)
  )
  return framed
}

// Starts it ahead of a first use (0.0.4 item 10: a held mic records at once, not once the worklet
// has loaded); nothing is recorded or opened by it
export function warm() {
  if (!hasWorklet()) return
  try {
    start()
  } catch (err) {
    console.error('media worklet warm:', err)
  }
}

// Ends the codec worklet while this JS still runs: a reload (a new language's direction,
// src/i18n.ts) would otherwise tear it down with the JS runtime, its pipe's callbacks into a
// runtime that is going away. What waits on it fails; the next request starts a new one
export function stop() {
  if (!worklet) return
  const ending = worklet
  for (const entry of waiting.values()) entry.reject(new Error('The codec worklet stopped'))
  waiting.clear()
  try {
    pipe?.destroy()
  } catch {}
  pipe = null
  worklet = null
  try {
    ending.terminate()
  } catch {}
}

function receive(data: Uint8Array) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const length = view.getUint32(0, true)
  let header: Header
  try {
    header = JSON.parse(b4a.toString(data.subarray(4, 4 + length)))
  } catch {
    return
  }
  const payload = data.subarray(4 + length)
  perf.count('media>', header.type ?? 're', data.byteLength)
  if (typeof header.re === 'number') {
    const pending = waiting.get(header.re)
    if (!pending) return
    waiting.delete(header.re)
    if (header.error) pending.reject(new Error(header.error))
    else pending.resolve({ ...header, payload })
    return
  }
  const set = header.type ? listeners.get(header.type) : null
  if (!set) return
  for (const fn of set) {
    try {
      fn(header, payload)
    } catch (err) {
      console.error('media worklet listener', header.type, err)
    }
  }
}

const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null

function bytesOf(text: string): Uint8Array {
  if (encoder) return encoder.encode(text)
  return (b4a as any).from(text)
}

function frame(header: Header, payload?: Uint8Array | null): Uint8Array {
  const json = bytesOf(JSON.stringify(header))
  const size = 4 + json.byteLength + (payload ? payload.byteLength : 0)
  const out = new Uint8Array(size)
  new DataView(out.buffer).setUint32(0, json.byteLength, true)
  out.set(json, 4)
  if (payload) out.set(payload, 4 + json.byteLength)
  return out
}

// Fire and forget
export function post(header: Header, payload?: Uint8Array | null) {
  const bytes = frame(header, payload)
  perf.count('media<', header.type, bytes.byteLength)
  start().write(bytes as any)
}

// A request; resolves with the answer's header and its payload
export function request(
  header: Header,
  payload?: Uint8Array | null,
  timeout = 60000
): Promise<any> {
  const framed = start()
  const id = nextId++
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id)
      reject(new Error('The codec worklet did not answer'))
    }, timeout)
    waiting.set(id, {
      resolve: (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      reject: (err) => {
        clearTimeout(timer)
        reject(err)
      }
    })
    framed.write(frame({ ...header, id }, payload) as any)
  })
}

export function on(type: string, fn: Listener): () => void {
  let set = listeners.get(type)
  if (!set) {
    set = new Set()
    listeners.set(type, set)
  }
  set.add(fn)
  return () => {
    set!.delete(fn)
  }
}
