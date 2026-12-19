// the phone never has the word list, so nobody learns it from the app and nothing completes a word
import { Platform } from 'react-native'

export function splitWords(text: string) {
  return String(text)
    .toLowerCase()
    .split(/[\s,;]+/)
    .map((token) => token.replace(/^\d+[.):-]?/, '').replace(/[^a-z]/g, ''))
    .filter(Boolean)
}

export const pad = (n: number) => String(n).padStart(2, '0')

// Gboard ignores autoCorrect={false}; no keyboard suggests for or learns from a visible-password field
export const WORD_INPUT = {
  autoCapitalize: 'none',
  autoCorrect: false,
  autoComplete: 'off',
  spellCheck: false,
  textContentType: 'none',
  importantForAutofill: 'no',
  keyboardType: Platform.OS === 'android' ? 'visible-password' : 'default'
} as const
