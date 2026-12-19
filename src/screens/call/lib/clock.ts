import { t } from '../../../i18n'
import { numberOf } from './safe'

export function clock(ms: unknown) {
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
