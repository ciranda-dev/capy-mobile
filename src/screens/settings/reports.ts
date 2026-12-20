import { Platform } from 'react-native'
import * as bus from '../../worker/bus'
import * as settings from '../../store/settings'
import pkg from '../../../package.json'
import { get } from './prefs'
import * as errors from './errors'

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

const AUTO_EVERY = 10 * 60 * 1000
let lastAuto = -Infinity
let ready = false

export function startAutoReports() {
  bus.on((message) => {
    if (message.type === 'feedback-reports') ready = message.ready === true
  })
  errors.onCapture((entry) => {
    if (!ready || get('autoErrorReports') !== true || entry.source === 'network') return
    if (performance.now() - lastAuto < AUTO_EVERY) return
    lastAuto = performance.now()
    sendErrorReport({ auto: true })
  })
}
