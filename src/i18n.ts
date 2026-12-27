import { I18nManager } from 'react-native'
import { getLocales } from 'expo-localization'
import { reloadAppAsync } from 'expo-modules-core'
import * as settings from './store/settings'
import onboarding from './screens/onboarding/strings'
import rooms from './screens/rooms/strings'
import chat from './screens/chat/strings'
import chatParts from './screens/chat/parts/strings'
import call from './screens/call/strings'
import meetings from './screens/meetings/strings'
import settingsStrings from './screens/settings/strings'
import settingsParts from './screens/settings/parts/strings'
import lockStrings from './lock/strings'
import aiStrings from './ai/strings'

type Words = Record<string, string | string[]>
type AreaStrings = Record<string, Words>

const AREAS: AreaStrings[] = [
  onboarding,
  rooms,
  chat,
  chatParts,
  call,
  meetings,
  settingsStrings,
  settingsParts,
  lockStrings,
  aiStrings
]
// a dictionary is read when its language is first spoken: the app starts with one, not with all of them
const DICTIONARIES: Record<string, () => { default: Words }> = {
  'pt-BR': () => require('./i18n/pt-BR.js'),
  es: () => require('./i18n/es.js'),
  ar: () => require('./i18n/ar.js'),
  'zh-CN': () => require('./i18n/zh-CN.js'),
  fr: () => require('./i18n/fr.js'),
  it: () => require('./i18n/it.js'),
  de: () => require('./i18n/de.js'),
  nl: () => require('./i18n/nl.js'),
  pl: () => require('./i18n/pl.js'),
  ru: () => require('./i18n/ru.js'),
  uk: () => require('./i18n/uk.js'),
  tr: () => require('./i18n/tr.js'),
  ja: () => require('./i18n/ja.js'),
  ko: () => require('./i18n/ko.js'),
  hi: () => require('./i18n/hi.js')
}
const merged = new Map<string, Words>()
function wordsOf(code: string): Words {
  if (!DICTIONARIES[code]) return {}
  if (!merged.has(code)) {
    merged.set(
      code,
      Object.assign({}, ...AREAS.map((area) => area[code]), DICTIONARIES[code]().default)
    )
  }
  return merged.get(code)!
}

export const LANGUAGES: { code: string; name: string; rtl?: boolean }[] = [
  { code: 'en', name: 'English' },
  { code: 'pt-BR', name: 'Português' },
  { code: 'es', name: 'Español' },
  { code: 'ar', name: 'العربية', rtl: true },
  { code: 'zh-CN', name: '简体中文' },
  { code: 'fr', name: 'Français' },
  { code: 'it', name: 'Italiano' },
  { code: 'de', name: 'Deutsch' },
  { code: 'nl', name: 'Nederlands' },
  { code: 'pl', name: 'Polski' },
  { code: 'ru', name: 'Русский' },
  { code: 'uk', name: 'Українська' },
  { code: 'tr', name: 'Türkçe' },
  { code: 'ja', name: '日本語' },
  { code: 'ko', name: '한국어' },
  { code: 'hi', name: 'हिन्दी' }
]

export function languageOf(locale: string | null | undefined) {
  const base = String(locale || '')
    .toLowerCase()
    .split(/[-_]/)[0]
  return LANGUAGES.find((item) => item.code.toLowerCase().split('-')[0] === base)?.code || 'en'
}

export function phoneLanguage() {
  for (const locale of getLocales()) {
    const code = languageOf(locale.languageTag)
    if (code !== 'en' || /^en\b/i.test(locale.languageTag)) return code
  }
  return 'en'
}

export function wanted() {
  const code = settings.get('languageAuto') ? phoneLanguage() : settings.get('language')
  return LANGUAGES.some((item) => item.code === code) ? code : 'en'
}

let chosen = LANGUAGES.find((item) => item.code === wanted()) || LANGUAGES[0]
export let lang = chosen.code
let words = wordsOf(lang)
export let rtl = chosen.rtl === true

// React Native applies RTL only on a fresh start, so a direction change reloads the JS
export function setLanguage(code: string, { auto = false }: { auto?: boolean } = {}) {
  const next =
    LANGUAGES.find((item) => item.code === (auto ? phoneLanguage() : code)) || LANGUAGES[0]
  const turns = (next.rtl === true) !== I18nManager.isRTL
  settings.set('languageAuto', auto, { quiet: turns })
  if (!auto) settings.set('language', code, { quiet: turns })
  if (turns) {
    reloadInto(next.rtl === true)
    return
  }
  chosen = next
  lang = chosen.code
  words = wordsOf(lang)
  rtl = chosen.rtl === true
}

// an RTL phone may open the app RTL (Android, iOS with ar.lproj): reload into its own direction once, never in a loop
export function applyDirection() {
  I18nManager.allowRTL(rtl)
  if (I18nManager.isRTL === rtl) {
    if (typeof settings.get('directionReloaded') === 'boolean') {
      settings.set('directionReloaded', null, { quiet: true })
    }
    return
  }
  if (settings.get('directionReloaded') === rtl) return I18nManager.forceRTL(rtl)
  settings.set('directionReloaded', rtl, { quiet: true })
  reloadInto(rtl)
}

const beforeReload = new Set<() => void>()
export function onLanguageReload(fn: () => void) {
  beforeReload.add(fn)
  return () => {
    beforeReload.delete(fn)
  }
}

let reloading = false
async function reloadInto(right: boolean) {
  if (reloading) return
  reloading = true
  I18nManager.allowRTL(right)
  I18nManager.forceRTL(right)
  await new Promise<void>((resolve) => requestIdleCallback(() => setTimeout(resolve, 250)))
  try {
    await require('./ai/worklet').stop()
  } catch {}
  try {
    require('./media/worklet').stop()
  } catch {}
  for (const fn of beforeReload) {
    try {
      fn()
    } catch {}
  }
  settings.flush()
  reloadAppAsync('The layout direction changed').catch(() => {
    reloading = false
  })
}

const FORMS = ['zero', 'one', 'two', 'few', 'many', 'other']

// Hermes on iOS has no Intl.PluralRules
function cldr(code: string, n: number) {
  if (code === 'ar') {
    const tens = n % 100
    if (n === 0) return 'zero'
    if (n === 1) return 'one'
    if (n === 2) return 'two'
    if (tens >= 3 && tens <= 10) return 'few'
    if (tens >= 11 && tens <= 99) return 'many'
    return 'other'
  }
  if (code === 'ru' || code === 'uk' || code === 'pl') {
    const unit = n % 10
    const tens = n % 100
    if (code === 'pl' ? n === 1 : unit === 1 && tens !== 11) return 'one'
    return unit >= 2 && unit <= 4 && (tens < 12 || tens > 14) ? 'few' : 'many'
  }
  if (code === 'pt-BR') return n === 0 || n === 1 ? 'one' : 'other'
  return n === 1 ? 'one' : 'other'
}

const plurals = new Map<string, (n: number) => string>()
function plural(code: string) {
  if (!plurals.has(code)) {
    const rules = typeof Intl?.PluralRules === 'function' ? new Intl.PluralRules(code) : null
    plurals.set(code, rules ? (n) => rules.select(n) : (n) => cldr(code, n))
  }
  return plurals.get(code)!
}

export function form(entry: string | string[], count: unknown, code = lang) {
  if (!Array.isArray(entry)) return entry
  const n = Number(count)
  const at = FORMS.indexOf(plural(code)(Number.isFinite(n) ? Math.abs(Math.trunc(n)) : 0))
  return entry[at] ?? entry[entry.length - 1]
}

const FSI = '⁨'
const PDI = '⁩'
const isolate = (value: unknown) =>
  typeof value === 'string' && value ? FSI + value + PDI : String(value)

export function t(text: string, vars?: Record<string, unknown>) {
  const out = form(words[text] ?? text.split('|')[0], vars?.count)
  if (!vars) return out
  return out.replace(/\{(\w+)\}/g, (all, name) =>
    name in vars ? (rtl ? isolate(vars[name]) : String(vars[name])) : all
  )
}

export const capital = (text: string) => text.charAt(0).toLocaleUpperCase(lang) + text.slice(1)

export function tIn(code: string, text: string, vars?: Record<string, unknown>) {
  const dict = wordsOf(code)
  const out = form(dict[text] ?? text.split('|')[0], vars?.count, code)
  if (!vars) return out
  return out.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all))
}
