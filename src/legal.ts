import { Linking } from 'react-native'
import pkg from '../package.json'
import { lang } from './i18n'

const SITE: string | null =
  typeof pkg.capy?.site === 'string' && pkg.capy.site.startsWith('https:') ? pkg.capy.site : null

export const hasLegal = SITE !== null

export function openLegal(doc: 'terms' | 'privacy') {
  if (!SITE) return
  Linking.openURL(SITE + (lang === 'pt-BR' ? '/pt-BR/' : '/') + doc).catch(() => {})
}
