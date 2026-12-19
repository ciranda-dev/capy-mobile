// Times and days, as the desktop says them (renderer/js/views/chat/format.js): the phone's clock
// (12 or 24 h as the person has it), the app's language for the words
import { t, lang, capital } from '../i18n'

const MINUTE = 60 * 1000
const DAY = 24 * 60 * 60 * 1000

function valid(at: unknown): at is number {
  return typeof at === 'number' && Math.abs(at) <= 8.64e15
}

function startOfDay(at: number) {
  const date = new Date(at)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

function daysAgo(at: number, now = Date.now()) {
  return Math.round((startOfDay(now) - startOfDay(at)) / DAY)
}

const clockLocale = () => (lang === 'en' ? undefined : lang)

export function timeOf(at: unknown) {
  if (!valid(at)) return ''
  return new Intl.DateTimeFormat(clockLocale(), { hour: '2-digit', minute: '2-digit' }).format(at)
}

// Today, Yesterday, Friday, October 3, 2025
export function dayLabel(at: unknown) {
  if (!valid(at)) return ''
  const ago = daysAgo(at)
  if (ago <= 0) return t('Today')
  if (ago === 1) return t('Yesterday')
  if (ago < 7) return capital(new Intl.DateTimeFormat(lang, { weekday: 'long' }).format(at))
  return capital(
    new Intl.DateTimeFormat(lang, { month: 'long', day: 'numeric', year: 'numeric' }).format(at)
  )
}

// The room list, as chat apps say it: now, 23:14, Yesterday, Fri, Oct 3, 10/3/25
export function shortWhen(at: unknown, now = Date.now()) {
  if (!valid(at)) return ''
  if (Math.abs(now - at) < MINUTE) return t('now')
  const ago = daysAgo(at, now)
  if (ago <= 0) return timeOf(at)
  if (ago === 1) return t('Yesterday')
  if (ago < 7) return capital(new Intl.DateTimeFormat(lang, { weekday: 'short' }).format(at))
  if (new Date(at).getFullYear() === new Date(now).getFullYear()) {
    return new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric' }).format(at)
  }
  return new Intl.DateTimeFormat(clockLocale(), {
    day: 'numeric',
    month: 'numeric',
    year: '2-digit'
  }).format(at)
}

// A thread's last reply: now, 2 min, 3 h, then as the room list says it
export function sinceOf(at: unknown, now = Date.now()) {
  if (!valid(at)) return ''
  const ago = now - at
  if (ago < MINUTE) return t('now')
  if (ago < 60 * MINUTE) return t('{count} min', { count: Math.floor(ago / MINUTE) })
  if (ago < DAY && daysAgo(at, now) <= 0) {
    return t('{count} h', { count: Math.floor(ago / (60 * MINUTE)) })
  }
  return shortWhen(at, now)
}

export function sameDay(a: number, b: number) {
  return new Date(a).toDateString() === new Date(b).toDateString()
}
