// M4·b–d · Type your 24 words (the desktop's onboarding/restore.js, Recovery's second step): 24
// boxes, three a row (WordsGrid). Several words at once (typed or pasted) fill the boxes from there,
// 24 fill them all; "Paste 24 words" reads the clipboard. Or the file Capy saved them in: the
// system's document picker gives a copy of it, the worker reads it ('restore-from-file' with its
// path), so the words never pass through this screen, and the copy is deleted as soon as it's read.
// The picker opens one at a time with every other (src/lib/picking.ts); when it can't open, the
// line under the boxes says so and typing the words stays the way on.
// Nothing here knows the word list or says anything about a word while it's typed (desktop 15.12,
// privacy first): no suggestion, no box that turns green or red, no count of words that aren't on
// it. The count is of boxes with something in them, Restore asks the worker once all 24 have, and
// its only verdict is one sentence, the same whatever was wrong. Once the words open an identity,
// the first run holds (flow.holdRecovery) for Recovery · Done; words new to this phone first look
// for your other devices (A6)
/* global __DEV__ */
import { useRef, useState } from 'react'
import { View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import * as DocumentPicker from 'expo-document-picker'
import { File } from 'expo-file-system'
import { useNavigation, useRoute } from '@react-navigation/native'
import { useTheme } from '../../theme/theme'
import { Button, Chip, Fit, Icon, T } from '../../ui'
import * as bus from '../../worker/bus'
import { t } from '../../i18n'
import { Frame, Quest } from './Frame'
import { splitWords } from './wordlist'
import { WordsGrid, WORDS, type WordsGridHandle } from './WordsGrid'
import { holdRecovery, releaseRecovery } from './flow'
import * as reminders from '../../store/reminders'
import { baseName } from './linking'
import { opened as picked } from '../../lib/picking'

const SAY_START = 'Welcome back. Type your words and I’ll find your identity.'
const SAY_OOPS = 'Hmm, I couldn’t open an identity with those. Check your paper, no rush.'
const SAY_FILE = 'Reading the file you picked. The words don’t go through this window.'
const WRONG = 'Those words don’t open an identity. Check the order and the spelling.'
// What the worker answers for words that make no identity (capy-worker's identity.js checkWords):
// it names the boxes, which this screen never repeats
const WORDS_REFUSED = /^(Not a recovery word|Type all \d+ words)/
const FILE_UNREAD = 'That file could not be read'

export function Restore() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  // Dev builds only: capy://dev/onboarding.Restore?words=… types a test identity's words into the
  // boxes, as fingers would (a simulator's paste asks first, and nobody can answer it from a
  // script); never in a release build, which ignores the parameter
  const devWords = useRoute<any>().params?.words
  const [typed, setTyped] = useState<string[]>(() => {
    const words = __DEV__ && typeof devWords === 'string' ? splitWords(devWords) : []
    return words.length === WORDS ? words : Array(WORDS).fill('')
  })
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState<string | null>(null) // the file's name, while it's read
  // After Restore only: the one sentence for words that open nothing, or the worker's own for
  // anything else (it can't open its store)
  const [error, setError] = useState<string | null>(null)
  // The saved file's picker couldn't open: said in the same line, the words still to be typed
  const [fileProblem, setFileProblem] = useState<string | null>(null)
  const grid = useRef<WordsGridHandle>(null)

  const paste = async () => {
    try {
      const words = splitWords(await Clipboard.getStringAsync())
      if (words.length === 0) throw new Error('empty')
      setError(null)
      grid.current?.fill(words)
    } catch {
      grid.current?.focus(0)
    }
  }

  const filled = typed.filter((word) => word.length > 0).length

  // The identity opened: words new here look for your other devices first (A6), else it's done
  const opened = (reply: bus.Message) => {
    // the words were typed here (or their file read): nothing to remind of them (0.0.4, item 16)
    reminders.start(reply.me?.key, 'done')
    navigation.replace(reply.state === 'pairing' ? 'onboarding.Devices' : 'onboarding.RecoveryDone')
  }

  const refused = (err: unknown) => {
    releaseRecovery()
    const message = err instanceof Error ? err.message : String(err)
    // One sentence for any words that open nothing: never which box, never whether a word is a
    // word. Anything else the worker says is said as it is
    setError(
      WORDS_REFUSED.test(message)
        ? t(WRONG)
        : message.startsWith(FILE_UNREAD)
          ? t('Capy couldn’t read that file.')
          : t(message)
    )
  }

  const send = async () => {
    if (busy || filled < WORDS) return
    setBusy(true)
    setError(null)
    holdRecovery()
    const words = typed.slice()
    try {
      const reply = await bus.request(
        { type: 'restore-identity', words },
        (m) => m.type === 'identity' && (m.state === 'pairing' || m.state === 'ready')
      )
      opened(reply)
    } catch (err) {
      setBusy(false)
      refused(err)
    }
  }

  // The saved file, picked in the system's documents and read by the worker
  const fromFile = async () => {
    if (busy) return
    setFileProblem(null)
    let result: DocumentPicker.DocumentPickerResult | null
    try {
      result = await picked(
        'file picker',
        () =>
          DocumentPicker.getDocumentAsync({
            type: ['text/plain', 'public.plain-text'],
            copyToCacheDirectory: true,
            multiple: false
          }),
        () => t('Capy couldn’t open your files. Try again, or type your words.'),
        () => t('Capy couldn’t open your files. Close Capy and open it again, or type your words.')
      )
    } catch (err) {
      setFileProblem(err instanceof Error ? err.message : t('Capy couldn’t read that file.'))
      return
    }
    if (!result || result.canceled || !result.assets?.[0]) return
    const asset = result.assets[0]
    const path = decodeURI(asset.uri.replace(/^file:\/\//, ''))
    setTyped(Array(WORDS).fill('')) // the grid stays empty while the file is read
    setBusy(true)
    setError(null)
    setReading(baseName(asset.name || path))
    holdRecovery()
    try {
      const reply = await bus.request(
        { type: 'restore-from-file', path },
        (m) => m.type === 'identity' && (m.state === 'pairing' || m.state === 'ready')
      )
      opened(reply)
    } catch (err) {
      setBusy(false)
      refused(err)
    } finally {
      setReading(null)
      // The picker's copy of the words goes as soon as the worker read it
      try {
        new File(asset.uri).delete()
      } catch {}
    }
  }

  return (
    <Frame
      say={error ? SAY_OOPS : reading ? SAY_FILE : SAY_START}
      sayAlso={[SAY_START, SAY_OOPS, SAY_FILE]}
    >
      <Quest
        eyebrow='Recovery · 24 words'
        steps={3}
        done={2}
        title='Type your 24 words'
        text='Paste all 24 at once into any box, or type them one by one.'
        actions={
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button
                kind='quiet'
                label={t('Back')}
                onPress={() => navigation.goBack()}
                style={{ flex: 1 }}
              />
              <Button
                label={t('Paste 24 words')}
                said='Paste 24 words'
                disabled={busy}
                onPress={paste}
                style={{ flex: 1.4 }}
              />
            </View>
            <Button
              kind='primary'
              xl
              wide
              label={busy ? t('Restoring…') : t('Restore identity')}
              said={busy ? 'Restoring…' : 'Restore identity'}
              also={[busy ? 'Restore identity' : 'Restoring…']}
              disabled={!busy && filled < WORDS}
              busy={busy}
              accessibilityHint={filled < WORDS ? t('{count} of 24', { count: filled }) : undefined}
              onPress={send}
            />
          </View>
        }
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            marginTop: 10,
            paddingBottom: 6
          }}
        >
          <Icon name='doc' size={18} color={theme.text3} />
          <T size={13} weight={600} color={theme.text2} style={{ flex: 1 }}>
            {t('Saved them as a text file?')}
          </T>
          <Button small label={t('Open a saved file…')} disabled={busy} onPress={fromFile} />
        </View>
        <Fit
          show='Capy reads and checks the file itself; the words never pass through this screen.'
          render={(text) => (
            <T size={12.5} muted lineHeight={17} style={{ marginBottom: 8 }}>
              {text}
            </T>
          )}
        />
        <WordsGrid
          ref={grid}
          typed={typed}
          onChange={(next) => {
            setError(null)
            setFileProblem(null)
            setTyped(next)
          }}
          onSubmit={send}
          disabled={busy}
        />
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            minHeight: 34,
            marginTop: 8
          }}
        >
          <Chip mono label={t('{count} of 24', { count: reading ? 0 : filled })} />
          {/* after Restore only: why the words opened nothing; its place is kept (10.8) */}
          <View style={{ flex: 1 }} accessibilityLiveRegion='polite'>
            <T
              size={12.5}
              color={error || fileProblem ? theme.danger : theme.text3}
              lineHeight={17}
            >
              {error ?? fileProblem ?? (reading ? t('Reading {file}…', { file: reading }) : '')}
            </T>
          </View>
        </View>
      </Quest>
    </Frame>
  )
}
