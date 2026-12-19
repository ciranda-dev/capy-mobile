// The error log (9.7), as the desktop's renderer/js/errors.js keeps it: what went wrong on this
// phone, for a bug or error report. The newest 30 of this version of the app, redacted as they
// come in, kept in this phone's settings file only: nothing leaves until someone sends a report,
// and the worker redacts it again then (feedback.js), with what it knows. It hears the view's
// uncaught errors (React Native's global handler, source 'window'), a worker that failed to start
// ('worker-failed', source 'worker'), an error the worker caught and lived through ('worker-error')
// and a peer it couldn't reach ('network-trouble', source 'network'). While a secure room is open
// (the chat area calls setSecureOpen) it hears nothing.
import { useSyncExternalStore } from 'react'
import * as bus from '../../worker/bus'
import * as settings from '../../store/settings'
import pkg from '../../../package.json'

type Entry = {
  source: 'window' | 'promise' | 'worker' | 'network'
  app: string
  at: number
  message: string
  stack?: string
  code?: number | null
  count?: number
}

const KEY = 'errorLog'
const MAX = 30
const APP = String(pkg.version || '')

let entries: Entry[] = load()
const listeners = new Set<() => void>()
const captureListeners = new Set<(entry: Entry) => void>()
let secure = false
let started = false

// The desktop's patterns that need nothing from the worker: links, e-mail addresses, paths
// outside the app's code, addresses, keys and base64
const APP_DIRS = ['src', 'workers', 'node_modules', 'spec', 'scripts']
function redact(text: unknown) {
  return String(text ?? '')
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"<>()\]]*/gi, (match) =>
      /^file:/i.test(match) ? codePath(match.replace(/^file:\/*/i, '/')) : '[link]'
    )
    .replace(/[^\s'"<>@()/\\[\]]+@[^\s'"<>@()/\\[\]]+\.[a-z]{2,}/gi, '[email]')
    .replace(/(?<![\w.@-])(?:~|[A-Za-z]:)?(?:[/\\][^\s/\\'"`()<>:,;]+){2,}[/\\]?/g, codePath)
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '[ip]')
    .replace(/\b[0-9a-f]{32,}\b/gi, '[key]')
    .replace(/\b[ybndrfg8ejkmcpqxot1uwisza345h769]{40,}\b/g, '[key]')
    .replace(/[A-Za-z0-9+/_-]{40,}={0,2}/g, (match) =>
      /\d.*\d.*\d.*\d/.test(match) && /[A-Z].*[A-Z].*[A-Z].*[A-Z]/.test(match) ? '[data]' : match
    )
}

function codePath(match: string) {
  const parts = match.split(/[/\\]/)
  const at = parts.findIndex((part) => APP_DIRS.includes(part))
  return at === -1 ? '[path]' : parts.slice(at).join('/')
}

function load(): Entry[] {
  const saved = settings.get(KEY)
  if (!Array.isArray(saved)) return []
  // After an update the log starts over: an older version's error must not head a report
  return saved.filter((entry) => entry && entry.app === APP).slice(-MAX)
}

function save() {
  settings.set(KEY, entries)
  for (const fn of listeners) fn()
}

export function capture(entry: Omit<Entry, 'app' | 'at'> & { at?: number }) {
  if (secure) return
  const clean: Entry = {
    source: entry.source,
    app: APP,
    at: entry.at || Date.now(),
    message: redact(entry.message).slice(0, 600)
  }
  if (entry.stack) clean.stack = redact(entry.stack).slice(0, 2000)
  if ('code' in entry) clean.code = entry.code
  const last = entries[entries.length - 1]
  if (last && last.source === clean.source && last.message === clean.message) {
    if (clean.at - last.at < 10000) {
      entries = [...entries.slice(0, -1), { ...last, count: (last.count || 1) + 1, at: clean.at }]
      save()
      return
    }
  }
  entries = [...entries, clean].slice(-MAX)
  save()
  for (const fn of captureListeners) fn(clean)
}

// Called with each new error (not a repeat that counted up): the automatic reports
export function onCapture(fn: (entry: Entry) => void) {
  captureListeners.add(fn)
  return () => {
    captureListeners.delete(fn)
  }
}

export function list() {
  return entries.map((entry) => ({ ...entry }))
}

export function clear() {
  entries = []
  save()
}

export function setSecureOpen(open: boolean) {
  secure = open === true
}

export function useErrors() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    () => entries
  )
}

type Handler = (error: any, fatal?: boolean) => void
type Utils = { getGlobalHandler: () => Handler; setGlobalHandler: (fn: Handler) => void }

// Listen for everything that goes wrong; bootSettings() calls it once
export function start() {
  if (started) return
  started = true
  const utils = (globalThis as unknown as { ErrorUtils?: Utils }).ErrorUtils
  if (utils) {
    const previous = utils.getGlobalHandler()
    utils.setGlobalHandler((error, fatal) => {
      try {
        capture({ source: 'window', message: error?.message ?? String(error), stack: error?.stack })
      } catch {}
      previous?.(error, fatal)
    })
  }
  bus.on((message) => {
    if (message.type === 'worker-failed') {
      capture({ source: 'worker', message: 'The worker stopped', code: null })
    } else if (message.type === 'worker-error') {
      capture({
        source: 'worker',
        at: Number.isFinite(message.at) ? message.at : undefined,
        message: `${message.kind || 'error'}: ${message.message}`,
        stack: typeof message.stack === 'string' ? message.stack : undefined
      })
    } else if (message.type === 'network-trouble') {
      capture({ source: 'network', at: message.at, message: String(message.message ?? '') })
    }
  })
}
