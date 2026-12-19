// "3 minutes ago", "12 days ago", as the desktop's views/settings/ui.js says it; and a date as
// "Oct 23, 2026" in the app's language (devices.js dateOf)
import { t, lang } from '../../../i18n'

export function ago(time: number) {
  const seconds = Math.max(0, Math.round((Date.now() - time) / 1000))
  const units: [number, () => string, (count: number) => string][] = [
    [31536000, () => t('1 year ago'), (count) => t('{count} years ago', { count })],
    [2592000, () => t('1 month ago'), (count) => t('{count} months ago', { count })],
    [86400, () => t('1 day ago'), (count) => t('{count} days ago', { count })],
    [3600, () => t('1 hour ago'), (count) => t('{count} hours ago', { count })],
    [60, () => t('1 minute ago'), (count) => t('{count} minutes ago', { count })]
  ]
  for (const [size, one, many] of units) {
    const count = Math.floor(seconds / size)
    if (count >= 1) return count === 1 ? one() : many(count)
  }
  return t('just now')
}

export function dateOf(time: number | null) {
  if (time === null) return '—'
  const date = new Date(time)
  if (Number.isNaN(date.getTime())) return '—'
  try {
    return date.toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' })
  } catch {
    return '—'
  }
}
