/* global __DEV__ */
// The one pipe between the view and the worker, as the template's src/App.tsx has it: the Bare
// worklet started with the bundle and the four args (as pear-mobile's PearRuntime.run does, through
// ./worklet.ts so its pipe is handled off the JavaScript thread), and FramedStream frames its IPC. Messages are JSON objects with a `type` (the desktop's protocol, see
// workers/lib/ipc.js); the updater's legacy strings stay plain strings, matched exactly.
import { useEffect, useRef } from 'react'
import FramedStream from 'framed-stream'
import b4a from 'b4a'
import bundle from '../worker.bundle.js'
import pkg from '../../package.json'
import * as perf from '../lib/perf'
import { createWorklet } from './worklet'

export type Message = { type: string; [key: string]: any }
type Listener = (message: Message) => void
type LegacyListener = (text: string) => void

const LEGACY = new Set([
  'updating',
  'updated',
  'minver-required',
  'pear:updateApplied',
  'Hello from worker'
])

// Never in the dev log: the words, a call's frames, what the worker asks the keystore to seal (a
// secure room's key, a linked device's own key, the 24 words) and the device link (it works for whoever has it);
// nor the blind peers' counts, asked every second while a send waits for them (chat/lib/kept.ts)
const QUIET = new Set([
  'blind-peers',
  'uploads',
  'network',
  'new-words',
  'words',
  'wordlist',
  'audio',
  'video',
  'seal',
  'device-link'
])

let pipe: FramedStream | null = null
const listeners = new Set<Listener>()
const legacyListeners = new Set<LegacyListener>()
const queue: string[] = []

export function start() {
  if (pipe) return
  // pear-mobile's PearRuntime.run (a worklet started with the bundle and the four args), with the
  // worklet's pipe handled off the JavaScript thread (./worklet.ts)
  const worklet = createWorklet('worker')
  worklet.start('/worker.bundle', bundle, [
    (!__DEV__).toString(),
    pkg.version,
    pkg.upgrade,
    pkg.productName ?? pkg.name
  ])
  pipe = new FramedStream(worklet.IPC)
  pipe.on('data', (data) => {
    const text = b4a.toString(data)
    if (LEGACY.has(text) || text.startsWith('pear:updateFailed')) {
      for (const fn of legacyListeners) fn(text)
      return
    }
    let message: Message
    try {
      message = JSON.parse(text)
    } catch {
      return
    }
    perf.count('worker>', message.type, data.byteLength)
    // Dev only, and never what holds the 24 words or a frame of a call
    if (__DEV__ && !QUIET.has(message.type)) console.log('worker →', message.type, short(message))
    for (const fn of listeners) {
      try {
        fn(message)
      } catch (err) {
        console.error('listener for', message.type, err)
      }
    }
  })
  pipe.on('error', (err) => console.error('worker pipe:', err))
  // The keys the app ships with (package.json#capy), sent as the desktop's main sends them
  // push: the ones that forward a push to the push gateway (0.0.4, item 17; capy-worker blind.js)
  send({ type: 'blind-peers', keys: pkg.capy.blindPeers, push: pkg.capy.pushPeers })
  send({ type: 'blind-relays', keys: pkg.capy.blindRelays })
  send({ type: 'feedback-key', key: pkg.capy.feedbackKey })
  for (const text of queue.splice(0)) pipe.write(text)
}

export function send(message: Message) {
  const text = JSON.stringify(message)
  perf.count('worker<', message.type, text.length)
  if (pipe) pipe.write(text)
  else queue.push(text)
}

// The updater's plain strings (the template's protocol): pear:applyUpdate
export function sendLegacy(text: string) {
  if (pipe) pipe.write(text)
}

export function on(fn: Listener) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function onLegacy(fn: LegacyListener) {
  legacyListeners.add(fn)
  return () => {
    legacyListeners.delete(fn)
  }
}

// Waits for the first message that matches, e.g. the answer to a request
export function once(match: (message: Message) => boolean, timeout = 30000): Promise<Message> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off()
      reject(new Error('The worker did not answer'))
    }, timeout)
    const off = on((message) => {
      if (!match(message)) return
      clearTimeout(timer)
      off()
      resolve(message)
    })
  })
}

// Sends a request and resolves with the worker's answer: the first message of the type it
// answers with (`answer`, or a function that picks it), for the same room when the request names
// one. Rejects with the worker's own sentence when it answers { type: 'error', request } (ipc.js),
// or when nothing comes in `timeout` ms. E.g.
//   const { words } = await request({ type: 'new-words' }, 'new-words')
//   const qr = await request({ type: 'get-invite-qr', roomId }, 'invite-qr')
export function request(
  message: Message,
  answer: string | ((reply: Message) => boolean),
  { timeout = 30000 }: { timeout?: number } = {}
): Promise<Message> {
  const sameRoom = (reply: Message) =>
    message.roomId === undefined || reply.roomId === undefined || reply.roomId === message.roomId
  const matches =
    typeof answer === 'function'
      ? answer
      : (reply: Message) => reply.type === answer && sameRoom(reply)
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off()
      reject(new Error('The worker did not answer'))
    }, timeout)
    const off = on((reply) => {
      if (reply.type === 'error' && reply.request === message.type && sameRoom(reply)) {
        clearTimeout(timer)
        off()
        reject(new WorkerError(reply.message, reply))
        return
      }
      if (!matches(reply)) return
      clearTimeout(timer)
      off()
      resolve(reply)
    })
    send(message)
  })
}

// A command the worker answers only when it fails (add-message, typing, read, set-reaction…):
// resolves once the worker took it without an error for `wait` ms, rejects with its sentence
export function command(message: Message, { wait = 1500 }: { wait?: number } = {}) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      off()
      resolve()
    }, wait)
    const off = on((reply) => {
      if (reply.type !== 'error' || reply.request !== message.type) return
      if (message.roomId !== undefined && reply.roomId !== message.roomId) return
      clearTimeout(timer)
      off()
      reject(new WorkerError(reply.message, reply))
    })
    send(message)
  })
}

export class WorkerError extends Error {
  reply: Message
  constructor(message: string, reply: Message) {
    super(message)
    this.reply = reply
  }
}

// Every message of a type while the component is on screen:
//   useWorker('typing', (m) => m.roomId === roomId && setTyping(m.keys))
export function useWorker(type: string | string[], handler: (message: Message) => void) {
  const latest = useRef(handler)
  latest.current = handler
  const key = Array.isArray(type) ? type.join('|') : type
  useEffect(() => {
    const types = new Set(key.split('|'))
    return on((message) => {
      if (types.has(message.type)) latest.current(message)
    })
  }, [key])
}

function short(message: Message) {
  const text = JSON.stringify(message)
  return text.length > 300 ? text.slice(0, 300) + '…' : text
}
