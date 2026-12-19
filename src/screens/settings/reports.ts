// Reports to the Capy team (9.7), the desktop's views/feedback/report.js without its dialog: the
// diagnostics a bug or error report may carry (versions, the system, a few settings, the error log;
// never messages, names, rooms, keys, addresses or the 24 words; the worker adds its own versions
// and the network's summary and redacts it all again before sealing), and an error report sent
// with nothing typed (Settings' "Send error reports automatically").
import { Platform } from 'react-native'
import * as bus from '../../worker/bus'
import * as settings from '../../store/settings'
import pkg from '../../../package.json'
import { get } from './prefs'
import * as errors from './errors'

// Settings flags a report may carry: how the app is set up, never what's in it
const FLAGS = [
  'theme',
  'accent',
  'language',
  'languageAuto',
  'readReceipts',
  'typing',
  'online',
  'notifications',
  'transcribe',
  'autoErrorReports',
  'linkPreviews',
  'appLock',
  'lock',
  'lockAfter',
  'downloads',
  'askBeforeLinks',
  'privacyScreen'
] as const

export function diagnostics() {
  const flags: Record<string, unknown> = {}
  for (const name of FLAGS) {
    const value = settings.get(name)
    flags[name] =
      value === undefined || value === null ? (get as (k: string) => unknown)(name) : value
  }
  return {
    app: String(pkg.version || ''),
    os: Platform.OS,
    osVersion: String(Platform.Version ?? ''),
    flags,
    errors: errors.list()
  }
}

let ref = 0
export const nextRef = () => 'report-' + Date.now().toString(36) + '-' + ++ref

// An error report with the diagnostics and nothing typed; resolves with the queued report, or
// null when the worker said no (no inbox, or enough reports for now)
export function sendErrorReport({ auto = false } = {}) {
  const id = nextRef()
  return bus
    .request(
      {
        type: 'feedback-send',
        ref: id,
        auto,
        report: { kind: 'error', diagnostics: diagnostics() }
      },
      (message) => message.type === 'feedback-sent' && message.ref === id,
      { timeout: 30000 }
    )
    .catch(() => null)
}

// At most one automatic report every ten minutes, never for a peer the network couldn't reach
const AUTO_EVERY = 10 * 60 * 1000
let lastAuto = 0
let ready = false

export function startAutoReports() {
  bus.on((message) => {
    if (message.type === 'feedback-reports') ready = message.ready === true
  })
  errors.onCapture((entry) => {
    if (!ready || get('autoErrorReports') !== true || entry.source === 'network') return
    if (Date.now() - lastAuto < AUTO_EVERY) return
    lastAuto = Date.now()
    sendErrorReport({ auto: true })
  })
}
