// What the device flow's screens read out of what the worker says (1.0.12, 16.1), apart from the
// screens: a platform's name, a phone or a computer, which card a link's state shows, a device's
// label and a date. The desktop's renderer/js/views/onboarding/linking.js and settings/device-facts.js
import { lang, t } from '../../i18n'

// What a platform the worker reports (the OS's own word) is called on screen; one Capy doesn't
// know shows as it came, if it's a short word, else nothing. Not words to translate
const PLATFORMS: Record<string, string> = {
  darwin: 'macOS',
  win32: 'Windows',
  linux: 'Linux',
  ios: 'iOS',
  android: 'Android'
}

export function platformName(platform: unknown) {
  if (typeof platform !== 'string') return ''
  if (Object.prototype.hasOwnProperty.call(PLATFORMS, platform)) return PLATFORMS[platform]
  return /^[a-z0-9]{1,16}$/i.test(platform) ? platform : ''
}

// A phone or a computer, from the platform it reports
export function deviceIcon(platform: unknown) {
  return platform === 'ios' || platform === 'android' ? 'smartphone' : 'laptop'
}

// "iPhone · iOS", or the name alone when the platform says nothing
export function deviceLabel(device: { name?: unknown; platform?: unknown } | null | undefined) {
  const name = typeof device?.name === 'string' && device.name ? device.name : t('Unnamed device')
  const platform = platformName(device?.platform)
  return platform ? name + ' · ' + platform : name
}

export type LinkView =
  'wait' | 'asked' | 'cantreach' | 'declined' | 'expired' | 'used' | 'two' | 'cancelled' | 'failed'

// What the waiting card shows for a state of the worker's link-status (capy-worker's link.js):
// 'wait' (the request is out), 'asked' (the other device has it, the person decides there), one of
// the refusals, or null for one it doesn't know
const ASKED = ['asked', 'accepted', 'joining', 'done']
const REFUSED = ['cantreach', 'declined', 'expired', 'used', 'two', 'cancelled', 'failed']

export function linkView(state: unknown): LinkView | null {
  if (state === 'asking' || state === 'connecting' || state === 'wait') return 'wait'
  if (typeof state !== 'string') return null
  if (ASKED.includes(state)) return 'asked'
  if (REFUSED.includes(state)) return state as LinkView
  return null
}

// "25 Oct 2026", in the app's language, or a dash when the time isn't one
export function dateOf(time: unknown) {
  if (typeof time !== 'number' || !Number.isFinite(time)) return '—'
  try {
    return new Date(time).toLocaleDateString(lang, {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    })
  } catch {
    return '—'
  }
}

// A path's last part, the file's name, for "Reading {file}…" (never the folders it's in)
export function baseName(path: string) {
  const name =
    String(path || '')
      .split(/[\\/]/)
      .filter(Boolean)
      .pop() || ''
  try {
    return decodeURIComponent(name).slice(0, 80)
  } catch {
    return name.slice(0, 80)
  }
}
