import { Linking } from 'react-native'
import pkg from '../package.json'
import { lang } from './i18n'

const SITE: string | null =
  typeof pkg.capy?.site === 'string' && pkg.capy.site.startsWith('https:') ? pkg.capy.site : null

// the languages the site is in
const SITE_LANGUAGES = ['pt-BR', 'es', 'ar', 'zh-CN']

export const hasLegal = SITE !== null

export function openLegal(doc: 'terms' | 'privacy') {
  if (!SITE) return
  Linking.openURL(SITE + (SITE_LANGUAGES.includes(lang) ? '/' + lang + '/' : '/') + doc).catch(
    () => {}
  )
}
