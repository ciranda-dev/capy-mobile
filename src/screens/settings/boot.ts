// What the worker hears from Settings when Capy starts, as the desktop's app.js says it on the
// worker's first word: the privacy switches ({ type: 'privacy' }), and again whenever one of them
// changes. The foundation calls bootSettings() once (App.tsx); a second call does nothing. 0.0.4
// (desktop 1.0.17): no 'voice-filter' any more, since the voice filter left Capy and a 1.0.17
// worker reads it as nothing at all.
import * as bus from '../../worker/bus'
import * as settings from '../../store/settings'
import { privacy } from './prefs'
import * as errors from './errors'
import * as status from './status'
import { startAutoReports } from './reports'

let booted = false
const last = { privacy: '' }

export function bootSettings() {
  if (booted) return
  booted = true
  errors.start()
  startAutoReports()
  bus.send({ type: 'get-feedback' }) // whether there's an inbox: Help & feedback shows then
  status.start()
  say()
  settings.subscribe(say)
}

// Sends what changed since it was last said (the store tells every change, of any key)
function say() {
  const nextPrivacy = JSON.stringify(privacy())
  if (nextPrivacy !== last.privacy) {
    last.privacy = nextPrivacy
    bus.send({ type: 'privacy', ...privacy() })
  }
}
