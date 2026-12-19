// Words for a meeting's times, as the desktop's renderer/js/views/schedule/state.js and editor.js
// say them: this phone's zone and clock, the app's language. A meeting keeps its own zone and says
// so when it differs ("14:30 in Lisbon"). The worker works the real dates out
// (workers/lib/schedule.js); what is here only words them, and the editor's summary line.
import { t, lang, capital } from '../../i18n'

export const MINUTE = 60 * 1000
export const DAY = 24 * 60 * 60 * 1000

// English keeps the phone's 12 or 24 h; the other languages their own (the desktop's clockLocale)
export const clockLocale = () => (lang === 'en' ? undefined : lang)

function format(options: Intl.DateTimeFormatOptions, locale: string | undefined = lang) {
  return new Intl.DateTimeFormat(locale, options)
}

export function myZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

export function startOfDay(at: number) {
  const date = new Date(at)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

export function firstOfMonth(at: number) {
  const date = new Date(at)
  return new Date(date.getFullYear(), date.getMonth(), 1).getTime()
}

export function pad(n: number) {
  return String(n).padStart(2, '0')
}

// A local day as YYYY-MM-DD
export function isoDate(at: number | Date) {
  const date = new Date(at)
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

export function localTime(at: Date) {
  return pad(at.getHours()) + ':' + pad(at.getMinutes())
}

// YYYY-MM-DD → local midnight of that day
export function dayOfDate(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}

export function weekdayOfDate(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function plusDays(date: string, days: number) {
  const [y, m, d] = date.split('-').map(Number)
  const at = new Date(Date.UTC(y, m - 1, d + days))
  return at.getUTCFullYear() + '-' + pad(at.getUTCMonth() + 1) + '-' + pad(at.getUTCDate())
}

export function timeOf(at: number) {
  return format({ hour: '2-digit', minute: '2-digit' }, clockLocale()).format(at)
}

export function timeRange(item: { start: number; end: number }) {
  return timeOf(item.start) + ' – ' + timeOf(item.end)
}

// Friday, October 23
export function longDay(at: number) {
  return capital(format({ weekday: 'long', month: 'long', day: 'numeric' }).format(at))
}

// Today, Tomorrow, Yesterday, or Wed, Oct 21 (long: Wednesday, October 21)
export function dayName(at: number, { long = false } = {}) {
  const days = Math.round((startOfDay(at) - startOfDay(Date.now())) / DAY)
  if (days === 0) return t('Today')
  if (days === 1) return t('Tomorrow')
  if (days === -1) return t('Yesterday')
  return long
    ? longDay(at)
    : capital(format({ weekday: 'short', month: 'short', day: 'numeric' }).format(at))
}

// Mon 26 Oct, the editor's date row (mono)
export function shortDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date
  return capital(
    format({ weekday: 'short', month: 'short', day: 'numeric' }).format(dayOfDate(date))
  )
}

export function monthTitle(at: number) {
  return capital(format({ month: 'long', year: 'numeric' }).format(at))
}

// "now", "in 25 min", "in 2 h", "tomorrow 09:30", "Wed 09:30", "Oct 30"
export function relative(
  item: { start: number; end: number; cancelled?: boolean; callId?: string | null },
  now = Date.now()
) {
  // "now" only when someone is in its call; else it is only the schedule that says so (P57)
  if (isOnNow(item, now)) {
    return item.callId ? t('now') : t('Scheduled now · nobody’s in the call yet')
  }
  const ms = item.start - now
  if (ms <= 0) return t('ended')
  const minutes = Math.ceil(ms / MINUTE)
  if (minutes < 60) return t('in {count} min', { count: minutes })
  if (minutes < 12 * 60) return t('in {count} h', { count: Math.round(minutes / 60) })
  const days = Math.round((startOfDay(item.start) - startOfDay(now)) / DAY)
  if (days === 1) return t('tomorrow {time}', { time: timeOf(item.start) })
  if (days < 7) return format({ weekday: 'short' }).format(item.start) + ' ' + timeOf(item.start)
  return format({ month: 'short', day: 'numeric' }).format(item.start)
}

export function isOnNow(
  item: { start: number; end: number; cancelled?: boolean; callId?: string | null },
  now = Date.now()
) {
  return !item.cancelled && ((now >= item.start && now < item.end) || !!item.callId)
}

export function cityOf(tz: string) {
  return tz.split('/').pop()!.replace(/_/g, ' ')
}

// Its own time where it was scheduled, when that zone isn't this one: "14:30 in Lisbon"
export function zoneNote(item: { tz?: string; start: number }) {
  if (!item.tz || item.tz === myZone()) return ''
  let theirs
  try {
    theirs = format(
      { hour: '2-digit', minute: '2-digit', timeZone: item.tz },
      clockLocale()
    ).format(item.start)
  } catch {
    return ''
  }
  if (theirs === timeOf(item.start)) return ''
  return t('{time} in {city}', { time: theirs, city: cityOf(item.tz) })
}

// 15 min, 1 h, 1 h 30 min
export function lengthName(minutes: unknown) {
  const total = Math.max(0, Number.isFinite(Number(minutes)) ? Number(minutes) : 0)
  if (total < 60) return t('{count} min', { count: total })
  const hours = Math.floor(total / 60)
  const rest = total % 60
  return rest ? t('{hours} h {minutes} min', { hours, minutes: rest }) : t('{hours} h', { hours })
}

// The time box of a row: "15 min", "1 h" (mono, two lines under the start)
export function shortLength(minutes: number) {
  return lengthName(minutes)
}

export const WEEKDAY_SHORT = () => [
  t('Sun'),
  t('Mon'),
  t('Tue'),
  t('Wed'),
  t('Thu'),
  t('Fri'),
  t('Sat')
]

export const WEEKDAY_NAMES = () => [
  t('Sunday'),
  t('Monday'),
  t('Tuesday'),
  t('Wednesday'),
  t('Thursday'),
  t('Friday'),
  t('Saturday')
]

// Sunday first, as Date.getDay() counts
export const WEEKDAY_LETTERS = () => [
  t('S|Sunday'),
  t('M|Monday'),
  t('T|Tuesday'),
  t('W|Wednesday'),
  t('T|Thursday'),
  t('F|Friday'),
  t('S|Saturday')
]

export type Repeat = { freq: string; days?: number[]; until?: string | null }

// "Every weekday", "Weekly on Mon, Wed", "Monthly on day 19", "…, until Dec 18"
export function repeatLabel({ repeat, date }: { repeat: Repeat; date: string }) {
  const days = repeat.days?.length ? repeat.days : [weekdayOfDate(date)]
  const short = WEEKDAY_SHORT()
  const names = days.map((day) => short[day]).join(', ')
  const label =
    (
      {
        none: t("Doesn't repeat"),
        daily: t('Every day'),
        weekdays: t('Every weekday'),
        weekly: t('Weekly on {days}', { days: names }),
        biweekly: t('Every 2 weeks on {days}', { days: names }),
        monthly: t('Monthly on day {day}', { day: Number(date.slice(8)) })
      } as Record<string, string>
    )[repeat.freq] || t("Doesn't repeat")
  if (repeat.freq === 'none' || !repeat.until) return label
  return t('{repeat}, until {date}', {
    repeat: label,
    date: format({ month: 'short', day: 'numeric' }).format(dayOfDate(repeat.until))
  })
}

// The first letter in lower case, for a label in the middle of a line ("Design · every weekday")
export function midLine(text: string) {
  return text.charAt(0).toLowerCase() + text.slice(1)
}

// ---- Zones (the editor's summary line and the zone list)

type Wall = { y: number; m: number; d: number; h: number; mi: number }
const formatters = new Map<string, Intl.DateTimeFormat>()

function wallOf(at: number, tz: string): Wall {
  let fmt = formatters.get(tz)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
    if (formatters.size > 64) formatters.clear()
    formatters.set(tz, fmt)
  }
  if (typeof fmt.formatToParts === 'function') {
    const parts: Record<string, string> = {}
    for (const { type, value } of fmt.formatToParts(new Date(at))) parts[type] = value
    return {
      y: Number(parts.year),
      m: Number(parts.month),
      d: Number(parts.day),
      h: Number(parts.hour) % 24,
      mi: Number(parts.minute)
    }
  }
  // "10/23/2026, 14:30": the same parts from the plain text
  const found = /(\d+)\/(\d+)\/(\d+),?\s+(\d+):(\d+)/.exec(fmt.format(new Date(at)))
  if (!found) throw new Error('no wall clock for ' + tz)
  const [, m, d, y, h, mi] = found.map(Number)
  return { y, m, d, h: h % 24, mi }
}

function offsetAt(at: number, tz: string) {
  const whole = at - (((at % MINUTE) + MINUTE) % MINUTE)
  const w = wallOf(whole, tz)
  return Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi) - whole
}

// A local date and time in a zone, as an instant (NaN when the zone isn't known here)
export function instantOf(date: string, time: string, tz: string) {
  try {
    const [y, m, d] = date.split('-').map(Number)
    const [hh, mm] = time.split(':').map(Number)
    const wall = Date.UTC(y, m - 1, d, hh, mm)
    return wall - offsetAt(wall - offsetAt(wall, tz), tz)
  } catch {
    return NaN
  }
}

export function isZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length > 100 || !/^[A-Za-z0-9_+\-/]+$/.test(tz)) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

// The zones a meeting can be set in: the phone's first, then every one this runtime knows (Hermes
// may not list them: then the world's main cities, as IANA names)
const CITIES = [
  'Pacific/Honolulu',
  'America/Anchorage',
  'America/Los_Angeles',
  'America/Vancouver',
  'America/Tijuana',
  'America/Denver',
  'America/Phoenix',
  'America/Chicago',
  'America/Mexico_City',
  'America/New_York',
  'America/Toronto',
  'America/Bogota',
  'America/Lima',
  'America/Caracas',
  'America/Halifax',
  'America/Santiago',
  'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires',
  'America/Montevideo',
  'Atlantic/Azores',
  'Atlantic/Reykjavik',
  'Europe/London',
  'Europe/Dublin',
  'Europe/Lisbon',
  'Africa/Casablanca',
  'Africa/Lagos',
  'Europe/Madrid',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Amsterdam',
  'Europe/Rome',
  'Europe/Stockholm',
  'Europe/Warsaw',
  'Africa/Cairo',
  'Africa/Johannesburg',
  'Europe/Athens',
  'Europe/Helsinki',
  'Europe/Kyiv',
  'Asia/Jerusalem',
  'Europe/Istanbul',
  'Asia/Beirut',
  'Asia/Amman',
  'Asia/Baghdad',
  'Asia/Riyadh',
  'Africa/Nairobi',
  'Europe/Moscow',
  'Asia/Tehran',
  'Asia/Dubai',
  'Asia/Baku',
  'Asia/Kabul',
  'Asia/Karachi',
  'Asia/Tashkent',
  'Asia/Kolkata',
  'Asia/Colombo',
  'Asia/Kathmandu',
  'Asia/Dhaka',
  'Asia/Yangon',
  'Asia/Bangkok',
  'Asia/Ho_Chi_Minh',
  'Asia/Jakarta',
  'Asia/Shanghai',
  'Asia/Hong_Kong',
  'Asia/Taipei',
  'Asia/Singapore',
  'Asia/Kuala_Lumpur',
  'Asia/Manila',
  'Australia/Perth',
  'Asia/Seoul',
  'Asia/Tokyo',
  'Australia/Adelaide',
  'Australia/Brisbane',
  'Australia/Sydney',
  'Australia/Melbourne',
  'Pacific/Noumea',
  'Pacific/Auckland',
  'Pacific/Fiji',
  'UTC'
]

let zoneList: string[] | null = null
export function zones() {
  if (!zoneList) {
    let all: string[] = []
    try {
      const list = (Intl as any).supportedValuesOf?.('timeZone')
      if (Array.isArray(list)) all = list
    } catch {}
    if (all.length === 0) all = CITIES.filter(isZone)
    zoneList = all
  }
  const mine = myZone()
  return [mine, ...zoneList.filter((tz) => tz !== mine)]
}

export function zoneName(tz: string) {
  return tz === myZone() ? t('{city} (yours)', { city: cityOf(tz) }) : tz.replace(/_/g, ' ')
}
