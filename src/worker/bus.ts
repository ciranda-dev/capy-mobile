/* global __DEV__ */
import { useEffect, useRef } from 'react'
import { AppState } from 'react-native'
import FramedStream from 'framed-stream'
import b4a from 'b4a'
import bundle from '../worker.bundle.js'
import pkg from '../../package.json'
import * as perf from '../lib/perf'
import { createWorklet } from './worklet'
import { endSearch, followApp, followSearch, holdIfSearching, multicast } from './multicast'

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

// never in the dev log: the words, call frames, what the keystore seals and the device link
const QUIET = new Set([
  'blind-peers',
  'uploads',
  'network',
  'new-words',
  'words',
  'wordlist',
  'audio',
  'screen-audio',
  'screen-ink',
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
  const worklet = createWorklet('worker')
  worklet.start('/worker.bundle', bundle, [
    (!__DEV__).toString(),
    pkg.version,
    pkg.upgrade,
    pkg.productName ?? pkg.name,
    '',
    '',
    String(multicast)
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
  send({
    type: 'blind-peers',
    keys: pkg.capy.blindPeers,
    push: pkg.capy.pushPeers,
    watch: pkg.capy.watchPeers,
    voip: pkg.capy.voipPeers
  })
  send({ type: 'blind-relays', keys: pkg.capy.blindRelays })
  send({ type: 'feedback-key', key: pkg.capy.feedbackKey })
  for (const text of queue.splice(0)) pipe.write(text)
  if (multicast) {
    on(followSearch)
    AppState.addEventListener('change', followApp)
    pipe.on('close', endSearch)
    holdIfSearching()
  }
}

export function send(message: Message) {
  const text = JSON.stringify(message)
  perf.count('worker<', message.type, text.length)
  if (pipe) pipe.write(text)
  else queue.push(text)
}

// dev links only: a frame as if the worker sent it, for screens with sample data
export function devFrame(message: Message) {
  if (!__DEV__) return
  for (const fn of listeners) fn(message)
}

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

const sameAsk = (message: Message, reply: Message) =>
  ['key', 'id', 'link', 'messageId'].every(
    (field) =>
      message[field] === undefined || reply[field] === undefined || reply[field] === message[field]
  )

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
      if (
        reply.type === 'error' &&
        reply.request === message.type &&
        sameRoom(reply) &&
        sameAsk(message, reply)
      ) {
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

export function command(message: Message, { wait = 1500 }: { wait?: number } = {}) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      off()
      resolve()
    }, wait)
    const off = on((reply) => {
      if (reply.type !== 'error' || reply.request !== message.type) return
      if (message.roomId !== undefined && reply.roomId !== message.roomId) return
      if (!sameAsk(message, reply)) return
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
