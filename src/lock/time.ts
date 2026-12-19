import { t } from '../i18n'

export function waitTime(ms: number) {
  const seconds = Math.max(1, Math.ceil(ms / 1000))
  if (seconds < 60) return seconds === 1 ? t('1 second') : t('{count} seconds', { count: seconds })
  const minutes = Math.ceil(seconds / 60)
  return minutes === 1 ? t('1 minute') : t('{count} minutes', { count: minutes })
}

export function clock(ms: number) {
  const seconds = Math.max(0, Math.ceil((Number(ms) || 0) / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}
