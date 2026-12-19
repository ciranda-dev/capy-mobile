// The 24 boxes the words are typed in (M4·b, and M5·i's small one in Reset your PIN): 3 × 8,
// numbered, mono, the next one lit. Several words at once (typed or pasted) fill the boxes from
// there, 24 fill them all; a space goes on to the next box, Backspace in an empty one back. Nothing
// here knows the word list or says anything about a word while it's typed (desktop 15.12, privacy
// first): no suggestion, no box that turns green or red, nothing announced per word. The keyboard
// is asked to complete, correct and learn nothing (WORD_INPUT).
import { useImperativeHandle, useRef, useState, type Ref } from 'react'
import { TextInput, View } from 'react-native'
import { useTheme } from '../../theme/theme'
import { fonts } from '../../theme/tokens'
import { T } from '../../ui'
import { t } from '../../i18n'
import { pad, splitWords, WORD_INPUT } from './wordlist'

export const WORDS = 24

export type WordsGridHandle = { focus: (index?: number) => void; fill: (words: string[]) => void }

export function WordsGrid({
  typed,
  onChange,
  onSubmit,
  small,
  disabled,
  ref
}: {
  typed: string[]
  onChange: (typed: string[]) => void
  onSubmit?: () => void
  small?: boolean
  disabled?: boolean
  ref?: Ref<WordsGridHandle>
}) {
  const theme = useTheme()
  const inputs = useRef<(TextInput | null)[]>([])
  const [focused, setFocused] = useState<number | null>(null)

  const fillFrom = (start: number, words: string[]) => {
    const from = words.length >= WORDS ? 0 : start
    const next = [...typed]
    words.slice(0, WORDS - from).forEach((word, k) => (next[from + k] = word))
    onChange(next)
    inputs.current[Math.min(from + words.length, WORDS - 1)]?.focus()
  }

  useImperativeHandle(ref, () => ({
    focus: (index = 0) => inputs.current[index]?.focus(),
    fill: (words) => fillFrom(0, words)
  }))

  const change = (i: number, raw: string) => {
    const value = raw.toLowerCase()
    if (/\s/.test(value.trim())) return fillFrom(i, splitWords(value)) // several at once
    const word = value.replace(/[^a-z]/g, '')
    const next = [...typed]
    next[i] = word
    onChange(next)
    if (word && /\s$/.test(value) && i < WORDS - 1) inputs.current[i + 1]?.focus()
  }

  const back = (i: number, key: string) => {
    if (key === 'Backspace' && typed[i] === '' && i > 0) inputs.current[i - 1]?.focus()
  }

  const filled = typed.filter((word) => word.length > 0).length
  const nextBox = typed.findIndex((word) => word.length === 0)

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {typed.map((word, i) => {
        const lit = focused === i || (focused === null && i === nextBox)
        return (
          <View
            key={i}
            style={{
              width: '31.5%',
              flexGrow: 1,
              flexDirection: 'row',
              gap: 6,
              alignItems: 'center',
              paddingHorizontal: 8,
              borderRadius: 10,
              backgroundColor: theme.inputBg,
              borderWidth: lit ? 2 : 1,
              borderColor: lit ? theme.accent : theme.inputLine,
              height: small ? 34 : 36
            }}
          >
            <T size={10} mono color={theme.text4} style={{ minWidth: 14 }}>
              {pad(i + 1)}
            </T>
            <TextInput
              ref={(el) => {
                inputs.current[i] = el
              }}
              accessibilityLabel={t('Word {number}', { number: i + 1 })}
              value={word}
              editable={!disabled}
              onChangeText={(text) => change(i, text)}
              onFocus={() => setFocused(i)}
              onBlur={() => setFocused(null)}
              onKeyPress={({ nativeEvent }) => back(i, nativeEvent.key)}
              onSubmitEditing={() =>
                filled === WORDS
                  ? onSubmit?.()
                  : i < WORDS - 1
                    ? inputs.current[i + 1]?.focus()
                    : undefined
              }
              submitBehavior='submit'
              returnKeyType={i < WORDS - 1 ? 'next' : 'done'}
              {...WORD_INPUT}
              selectionColor={theme.accent}
              style={{
                flex: 1,
                fontFamily: fonts.mono500,
                fontSize: small ? 11.5 : 12.5,
                color: theme.text,
                paddingVertical: 0
              }}
            />
          </View>
        )
      })}
    </View>
  )
}
