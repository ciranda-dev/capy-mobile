// A box that keeps its size whatever it says (the desktop's 10.8 rule, "the layout doesn't move: a
// box keeps its size in every state", its ui/fit.js): every text the box may show (each state, in
// each of the four languages) is drawn in the same place, invisibly and hidden from VoiceOver /
// TalkBack, and the one that is meant shows over them. The box is as big as the biggest of them,
// so switching the language (or the state) never moves what's around it.
import type { ReactNode } from 'react'
import { View, type ViewStyle } from 'react-native'
import { LANGUAGES, lang, t, tIn } from '../i18n'

export type Said = string | { key: string; vars?: Record<string, unknown> }

const keyOf = (said: Said) => (typeof said === 'string' ? said : said.key)
const varsOf = (said: Said) => (typeof said === 'string' ? undefined : said.vars)

// Every text `said` may be, in every language, the shown one (show) on top. render() draws one text
export function Fit({
  show,
  also = [],
  render,
  style,
  inline = false,
  languages = 'all'
}: {
  show: Said // the text shown now, its English key
  also?: Said[] // the other texts this box may show in other states
  render: (text: string) => ReactNode
  style?: ViewStyle
  // A one-line label in a box sized by its content (a button): keeps the widest text's width.
  // Otherwise (a block in a box of a set width) it keeps the tallest text's height
  inline?: boolean
  // 'all': every language's text is reserved (the first screen, where the language is picked and
  // nothing may move). 'current': the app's language only, in each of its states (a button: the
  // app redraws whole in a new language, so a label need not keep room for Portuguese while it
  // says English, which left its icon and its label off centre)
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

// The app's language right now, for a key that redraws the screen when it changes
export const languageNow = () => lang
