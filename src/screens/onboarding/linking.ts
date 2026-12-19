import { lang, t } from '../../i18n'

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

export function deviceIcon(platform: unknown) {
  return platform === 'ios' || platform === 'android' ? 'smartphone' : 'laptop'
}

export function deviceLabel(device: { name?: unknown; platform?: unknown } | null | undefined) {
  const name = typeof device?.name === 'string' && device.name ? device.name : t('Unnamed device')
  const platform = platformName(device?.platform)
  return platform ? name + ' · ' + platform : name
}

export type LinkView =
  'wait' | 'asked' | 'cantreach' | 'declined' | 'expired' | 'used' | 'two' | 'cancelled' | 'failed'

const ASKED = ['asked', 'accepted', 'joining', 'done']
const REFUSED = ['cantreach', 'declined', 'expired', 'used', 'two', 'cancelled', 'failed']

export function linkView(state: unknown): LinkView | null {
  if (state === 'asking' || state === 'connecting' || state === 'wait') return 'wait'
  if (typeof state !== 'string') return null
  if (ASKED.includes(state)) return 'asked'
  if (REFUSED.includes(state)) return state as LinkView
  return null
}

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
