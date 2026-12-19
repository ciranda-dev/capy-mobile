// Times of a call, as the desktop writes them: the call's clock (renderer/js/views/call/insights.js
// clock: 75000 → "1:15", an hour on → "1:02:03") and how long something ran (ui/duration.js
// lengthOf: "under a minute", "15 min", "1 h 5 min")
import { t } from '../../../i18n'
import { numberOf } from './safe'

export function clock(ms: unknown) {
  // (a peer's NaN, Infinity or negative time reads as the start)
  const seconds = Math.floor(Math.max(0, numberOf(ms)) / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const ss = String(seconds % 60).padStart(2, '0')
  if (hours > 0) return hours + ':' + String(minutes % 60).padStart(2, '0') + ':' + ss
  return minutes + ':' + ss
}

export function lengthOf(ms: unknown) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 60000) return t('under a minute')
  const total = Math.round(ms / 60000)
  if (total < 60) return t('{count} min', { count: total })
  return t('{hours} h {minutes} min', { hours: Math.floor(total / 60), minutes: total % 60 })
}
