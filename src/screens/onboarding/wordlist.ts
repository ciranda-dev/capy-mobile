// Words as a person types or pastes them (the desktop's onboarding/words.js). The phone never has
// the word list (desktop 15.12, privacy first: nobody learns it from the app, and nothing completes
// a word): the worker checks the words, once, when Restore is pressed, and nothing here says which
// ones are on it.
import { Platform } from 'react-native'

// "1. orbit 2) maple, velvet" → ['orbit', 'maple', 'velvet']
export function splitWords(text: string) {
  return String(text)
    .toLowerCase()
    .split(/[\s,;]+/)
    .map((token) => token.replace(/^\d+[.):-]?/, '').replace(/[^a-z]/g, ''))
    .filter(Boolean)
}

export const pad = (n: number) => String(n).padStart(2, '0')

// What a box for one of the words asks of the keyboard and the system: nothing to complete,
// correct, capitalise, spell-check, fill in or learn (desktop's onboarding/fields.js). On Android
// autoCorrect={false} only sets TYPE_TEXT_FLAG_NO_SUGGESTIONS, which Gboard ignores (it still
// offered words over the boxes on the emulator); a visible-password field is one no keyboard
// suggests for or learns from, and the letters still show, as they do on paper
export const WORD_INPUT = {
  autoCapitalize: 'none',
  autoCorrect: false,
  autoComplete: 'off',
  spellCheck: false,
  textContentType: 'none',
  importantForAutofill: 'no',
  keyboardType: Platform.OS === 'android' ? 'visible-password' : 'default'
} as const
