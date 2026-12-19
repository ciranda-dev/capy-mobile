// The app's words, as the desktop's renderer/js/i18n.js has them: the English text is the key,
// t('Copy invite') is English as it stands, and a language's dictionary maps it. The
// dictionaries are the desktop's own (src/i18n/*.js, copied), so a text the phone shares with the
// desktop is translated the day the language is turned on. {name} placeholders are filled from
// `vars`; a text with a {count} may have six plural forms (Arabic). The phone starts in English
// (the language row's other choices come with Settings → Appearance, batch 3).
import { I18nManager, InteractionManager } from 'react-native'
import { getLocales } from 'expo-localization'
import { reloadAppAsync } from 'expo-modules-core'
import * as settings from './store/settings'
import ptBR from './i18n/pt-BR.js'
import es from './i18n/es.js'
import ar from './i18n/ar.js'
import onboarding from './screens/onboarding/strings'
import rooms from './screens/rooms/strings'
import chat from './screens/chat/strings'
import call from './screens/call/strings'
import meetings from './screens/meetings/strings'
import settingsStrings from './screens/settings/strings'
import lockStrings from './lock/strings'
import aiStrings from './ai/strings'

type Words = Record<string, string | string[]>
type AreaStrings = { 'pt-BR': Words; es: Words; ar: Words }

// Each area's own strings (src/screens/<area>/strings.ts: what the phone says that the desktop
// doesn't), under the desktop's: a text both have reads as the desktop says it
const AREAS: AreaStrings[] = [
  onboarding,
  rooms,
  chat,
  call,
  meetings,
  settingsStrings,
  lockStrings,
  aiStrings
]
const merged = (code: keyof AreaStrings, desktop: Words): Words =>
  Object.assign({}, ...AREAS.map((area) => area[code] || {}), desktop)

export const LANGUAGES: { code: string; name: string; rtl: boolean; words?: Words }[] = [
  { code: 'en', name: 'English', rtl: false },
  { code: 'pt-BR', name: 'Português', rtl: false, words: merged('pt-BR', ptBR) },
  { code: 'es', name: 'Español', rtl: false, words: merged('es', es) },
  { code: 'ar', name: 'العربية', rtl: true, words: merged('ar', ar) }
]

export function languageOf(locale: string | null | undefined) {
  const base = String(locale || '')
    .toLowerCase()
    .split(/[-_]/)[0]
  return LANGUAGES.find((item) => item.code.toLowerCase().split('-')[0] === base)?.code || 'en'
}

// "Match my phone": the first of the phone's languages Capy speaks, or English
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
let words: Words = chosen.words || {}
export let rtl = chosen.rtl

// Called by Settings → Appearance and the welcome screen's language select. It persists, and the app
// redraws in it at once (App.tsx keys the navigator on the language). Arabic turns the layout right
// to left, which React Native applies only on a fresh start (I18nManager.forceRTL), so a change of
// direction reloads the JS instead (the desktop reloads its window, 11.3). That reload waits: no
// redraw first (the choice is kept quietly), the current commit settles, and the AI's and the
// codecs' worklets stop while this JS still runs, so the reload never lands mid-commit or tears
// down a worklet that holds handles
export function setLanguage(code: string, { auto = false }: { auto?: boolean } = {}) {
  const next =
    LANGUAGES.find((item) => item.code === (auto ? phoneLanguage() : code)) || LANGUAGES[0]
  const turns = next.rtl !== I18nManager.isRTL
  settings.set('languageAuto', auto, { quiet: turns })
  if (!auto) settings.set('language', code, { quiet: turns })
  if (turns) {
    reloadInto(next.rtl)
    return
  }
  chosen = next
  lang = chosen.code
  words = chosen.words || {}
  rtl = chosen.rtl
}

// The layout's direction follows the language at start (App.tsx): React Native takes it at the
// next start, and the language already is the saved one
export function applyDirection() {
  I18nManager.allowRTL(rtl)
  if (I18nManager.isRTL !== rtl) I18nManager.forceRTL(rtl)
}

// What must be kept across the reload (the screen the person was on: navigation/place.ts)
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
  await new Promise<void>((resolve) =>
    InteractionManager.runAfterInteractions(() => setTimeout(resolve, 250))
  )
  try {
    await require('./ai').stop()
  } catch {}
  try {
    require('./media/worklet').stop()
  } catch {}
  for (const fn of beforeReload) {
    try {
      fn()
    } catch {}
  }
  settings.flush() // a settings write waiting goes first
  reloadAppAsync('The layout direction changed').catch(() => {
    reloading = false
  })
}

const FORMS = ['zero', 'one', 'two', 'few', 'many', 'other']

// Hermes on iOS has no Intl.PluralRules: there the four languages' CLDR rules (integers, the
// counts Capy shows) stand in for it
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

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

// A text in another language than the app's (the desktop's say()): what keeps a box the size of
// its longest language (src/ui/Fit.tsx)
export function tIn(code: string, text: string, vars?: Record<string, unknown>) {
  const dict = LANGUAGES.find((item) => item.code === code)?.words || {}
  const out = form(dict[text] ?? text.split('|')[0], vars?.count, code)
  if (!vars) return out
  return out.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all))
}
