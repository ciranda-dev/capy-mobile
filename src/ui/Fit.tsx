import type { ReactNode } from 'react'
import { View, type ViewStyle } from 'react-native'
import { LANGUAGES, lang, t, tIn } from '../i18n'

export type Said = string | { key: string; vars?: Record<string, unknown> }

const keyOf = (said: Said) => (typeof said === 'string' ? said : said.key)
const varsOf = (said: Said) => (typeof said === 'string' ? undefined : said.vars)

export function Fit({
  show,
  also = [],
  render,
  style,
  inline = false,
  languages = 'all'
}: {
  show: Said
  also?: Said[]
  render: (text: string) => ReactNode
  style?: ViewStyle
  inline?: boolean
  languages?: 'all' | 'current'
}) {
  const all = [show, ...also]
  const hidden: string[] = []
  const codes = languages === 'all' ? LANGUAGES.map((item) => item.code) : [lang]
  for (const said of all) {
    for (const code of codes) {
      const text = tIn(code, keyOf(said), varsOf(said))
      if (!hidden.includes(text)) hidden.push(text)
    }
  }
  const current = t(keyOf(show), varsOf(show))
  if (inline) {
    return (
      <View style={[{ alignItems: 'center' }, style]}>
        {hidden.map((text, i) => (
          <View
            key={i}
            style={{ height: 0, overflow: 'hidden', opacity: 0 }}
            accessibilityElementsHidden
            importantForAccessibility='no-hide-descendants'
            pointerEvents='none'
          >
            {render(text)}
          </View>
        ))}
        {render(current)}
      </View>
    )
  }
  return (
    <View style={[{ flexDirection: 'row' }, style]}>
      {hidden.map((text, i) => (
        <View
          key={i}
          style={{ width: '100%', marginEnd: '-100%', opacity: 0 }}
          accessibilityElementsHidden
          importantForAccessibility='no-hide-descendants'
          pointerEvents='none'
        >
          {render(text)}
        </View>
      ))}
      <View style={{ width: '100%', marginEnd: '-100%' }}>{render(current)}</View>
    </View>
  )
}

export const languageNow = () => lang
