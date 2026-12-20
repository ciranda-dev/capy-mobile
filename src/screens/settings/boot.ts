import * as bus from '../../worker/bus'
import * as settings from '../../store/settings'
import { privacy } from './prefs'
import * as errors from './errors'
import * as status from './status'
import { startAutoReports } from './reports'
import { startWatchGateways } from '../../watch/sync'

let booted = false
const last = { privacy: '' }

export function bootSettings() {
  if (booted) return
  booted = true
  errors.start()
  startAutoReports()
  bus.send({ type: 'get-feedback' })
  status.start()
  startWatchGateways()
  say()
  settings.subscribe(say)
}

function say() {
  const nextPrivacy = JSON.stringify(privacy())
  if (nextPrivacy !== last.privacy) {
    last.privacy = nextPrivacy
    bus.send({ type: 'privacy', ...privacy() })
  }
}
