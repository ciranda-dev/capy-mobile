// F2 · Recovery words, the desktop's credentials card (views/settings/recovery.js) on a phone: the
// 24 words stay blurred until Face ID, Touch ID or the fingerprint says it's you (or, with none
// enrolled, a press held for a moment, as the desktop does without Touch ID). Only then are they
// asked from the worker ('get-words'); they hide again after 60 s with a countdown, and at once
// when Capy leaves the front, and the page asks to be kept out of screenshots, recordings and the
// app switcher while it is open (expo-screen-capture). iOS doesn't promise that request (it has no
// API to block a screenshot), so the words don't rest on it (M5, src/lock/capture.ts): while the
// screen is recorded, mirrored or shared they hide and Reveal waits, and after a screenshot taken
// while they showed they hide and the page says to delete it. Copy words, Save as a text file (the share
// sheet: nothing is written by Capy) and Check 3 words (three of them typed from the paper, the
// one check there is, optional: 0.0.4 item 16, the desktop's 1.0.17). The words are never logged,
// kept in a store or put anywhere else. The pill says where the person is on the path (Not saved
// yet, Shown, Checked; src/store/reminders.ts), and the room list's card opens this page with an
// intent: 'reveal' (the page as it is) or 'check' (Check 3 words, after the gate).
// 1.0.12 (16.1, 16d): with Lock Capy on, the lock asks first (the face, or
// the PIN on request). A phone linked from another device has no words: the page says where
// they are and shows, copies and saves nothing. The phone that keeps them can forget them here and
// go on as a linked one (M4·h, 'forget-words-here': it makes a key of its own from the words first).
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Pressable, Share, TextInput, View } from 'react-native'
import { useFocusEffect, useRoute } from '@react-navigation/native'
import * as ScreenCapture from 'expo-screen-capture'
import {
  Button,
  ButtonRow,
  CapySays,
  Cell,
  Chip,
  Eyebrow,
  Group,
  GroupHeader,
  Hero,
  HoldButton,
  Icon,
  T
} from '../../ui'
import { native } from '../../lock/native'
import { useTheme } from '../../theme/theme'
import { fonts } from '../../theme/tokens'
import { useMe } from '../../store/me'
import { t, capital } from '../../i18n'
import * as bus from '../../worker/bus'
import * as reminders from '../../store/reminders'
import { backupCheckedAt, markBackupChecked, usePref } from './prefs'
import { Card, Heading, Note, Page } from './parts/Page'
import { ago } from './parts/ago'
import { Widest } from './parts/Fit'
import { authenticate, biometricKind, revealLabel, type Kind } from './parts/biometrics'
import { ConfirmSheet } from './parts/ConfirmSheet'
import { useCloseOnBlur } from './parts/blur'
import { useDevices } from './deviceList'
import { askLock, cancelLock, snapshot as lockSnapshot } from '../../lock/state'
import { useCaptured, useScreenshot } from '../../lock/capture'
import { CaptureNote } from '../../lock/CaptureNote'
import { gateWhy } from '../../lock/words'
import { dateOf } from '../onboarding/linking'

const SHOWN_FOR = 60 // seconds
const CHECK_LABELS = ['Check', 'Type 1 more', 'Type 2 more', 'Type 3 words'] // by words missing
const COPIED_FOR = 60 // seconds the words stay on this phone's clipboard (0.0.2, item 14)
// Widths of the blurred placeholders, so the hidden grid looks like words (no real word is on
// screen until they are revealed)
const PLACEHOLDER = [5, 5, 6, 6, 6, 6, 5, 5, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 5, 4, 6, 6, 6]
const pad = (n: number) => String(n).padStart(2, '0')
const WARNING =
  'Anyone with these 24 words can take over your Capy account. Keep the file somewhere safe and never share it.'

export default function Recovery() {
  const { me } = useMe()
  return me && !me.words ? <Linked /> : <WordsHere />
}

// M4·f · On a linked phone: no words, no reveal; who keeps them and since when
function Linked() {
  const devices = useDevices()
  const keeper = (devices || []).find((device) => device.words && !device.me) || null
  const mine = (devices || []).find((device) => device.me) || null
  return (
    <Page title={t('Recovery words')}>
      <Hero icon='key' title={t('Your 24 words')} line={t('They aren’t on this device.')} />
      <Card style={{ marginTop: 12, gap: 8 }}>
        <T size={14.5} lineHeight={20}>
          {keeper
            ? t('Your 24 words aren’t on this device. They’re on {name} and on your paper.', {
                name: keeper.name
              })
            : t('Your 24 words aren’t on this device. They’re on your paper.')}
        </T>
        <T size={14} muted lineHeight={20}>
          {mine?.by
            ? t(
                'This device was linked from {name} on {date}. Nothing here can show, copy or save the words.',
                { name: mine.by, date: dateOf(mine.at) }
              )
            : t('Nothing here can show, copy or save the words.')}
        </T>
      </Card>
      {keeper ? (
        <CapySays style={{ marginTop: 14 }}>
          {t(
            'To add a device or to recover the account, use {name} or your paper. Nothing on this phone can reveal the words.',
            { name: keeper.name }
          )}
        </CapySays>
      ) : null}
    </Page>
  )
}

// M4·g · On the phone that keeps the words
function WordsHere() {
  const theme = useTheme()
  const { me } = useMe()
  const devices = useDevices()
  const other = (devices || []).find((device) => device.words && !device.me) || null
  const [forgetting, setForgetting] = useState(false)
  const [forgetBusy, setForgetBusy] = useState(false)
  useCloseOnBlur(() => setForgetting(false))
  usePref('backupChecked')
  reminders.useRecord(me?.key)
  const intent = useRoute<any>().params?.intent as 'reveal' | 'check' | undefined
  const [kind, setKind] = useState<Kind | 'unknown'>('unknown')
  const [words, setWords] = useState<string[] | null>(null)
  const [left, setLeft] = useState(0)
  const [note, setNote] = useState<{ copy?: string; save?: string; line?: string }>({})
  const [quiz, setQuiz] = useState<{ all: string[]; positions: number[] } | null>(null)
  // Copy words only where the phone can keep the copy to itself and clear it (the lock module's
  // copySecret, 0.0.2): a build from before offers Save as a text file alone
  const canCopy = typeof native?.copySecret === 'function'

  useEffect(() => {
    biometricKind().then(setKind)
  }, [])

  // Out of screenshots and recordings while the page is open; the app switcher's card blurred
  // (iOS; Android's FLAG_SECURE covers the switcher too)
  ScreenCapture.usePreventScreenCapture('recovery-words')
  useEffect(() => {
    ScreenCapture.enableAppSwitcherProtectionAsync(0.9).catch(() => {})
    return () => {
      ScreenCapture.disableAppSwitcherProtectionAsync().catch(() => {})
    }
  }, [])

  const conceal = useCallback(() => {
    setWords(null)
    setLeft(0)
  }, [])

  // While the screen is recorded, mirrored or shared, the words hide and Reveal waits; a
  // screenshot taken while they showed hides them too, and the page says what to do with it
  const captured = useCaptured()
  const capturedNow = useRef(captured)
  capturedNow.current = captured
  const [shot, setShot] = useState(false)
  const wordsNow = useRef<string[] | null>(null)
  wordsNow.current = words
  useEffect(() => {
    if (captured) conceal()
  }, [captured, conceal])
  useScreenshot(
    useCallback(() => {
      if (!wordsNow.current) return
      conceal()
      setShot(true)
    }, [conceal])
  )

  // Hidden at once when Capy leaves the front, and when the page does
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        conceal()
        setQuiz(null)
      }
    })
    return () => sub.remove()
  }, [conceal])
  useFocusEffect(
    useCallback(
      () => () => {
        conceal()
        setQuiz(null)
        cancelLock() // a question of the lock for the words goes with the page
      },
      [conceal]
    )
  )

  // The countdown
  useEffect(() => {
    if (!words) return
    const timer = setInterval(() => {
      setLeft((now) => {
        if (now <= 1) {
          clearInterval(timer)
          setWords(null)
          return 0
        }
        return now - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [words])

  async function fetchWords() {
    const reply = await bus.request({ type: 'get-words' }, 'words', { timeout: 10000 })
    return Array.isArray(reply.words) ? (reply.words as string[]) : []
  }

  // With Lock Capy on, the lock asks (the face, or the PIN on request); without, the face or the
  // finger where the phone has one, else the hold was the gesture
  function ask(reason: string) {
    if (lockSnapshot().method !== 'off') {
      return askLock(gateWhy(lockSnapshot().bio, 'words'), capital(t(reason)))
    }
    if (kind === null) return Promise.resolve(true)
    return authenticate(capital(t(reason)))
  }

  async function show() {
    if (capturedNow.current) return
    if (!(await ask('show your recovery words'))) return
    try {
      const all = await fetchWords()
      if (all.length !== 24 || capturedNow.current) return
      setQuiz(null)
      setWords(all)
      setLeft(SHOWN_FOR)
      reminders.markShown(me?.key) // the room list's card softens into "Checked your paper?"
    } catch {}
  }

  // The copy stays on this phone (never Handoff's Universal Clipboard) and clears by itself after
  // a minute, both done by the phone (lock/native.ts copySecret); the line under the buttons says so
  async function copy() {
    if (!words || !native?.copySecret) return
    try {
      await native.copySecret(words.join(' '), COPIED_FOR)
      setNote({
        copy: t('Copied ✓'),
        line: t('On this phone only. The clipboard clears in a minute.')
      })
    } catch {
      setNote({ copy: t("Couldn't copy") })
    }
    setTimeout(() => setNote({}), 4000)
  }

  // The desktop's words file (ui/words-file.js): a title, the warning, then 01–24, through the
  // share sheet, as the onboarding saves it; Capy writes nothing itself
  async function save() {
    if (!words) return
    const text = [
      t('Capy recovery words'),
      t(WARNING),
      '',
      ...words.map((word, i) => pad(i + 1) + '. ' + word)
    ].join('\n')
    try {
      const result = await Share.share({ message: text + '\n', title: t('Capy recovery words') })
      if (result.action === Share.dismissedAction) return
      setNote({ save: t('Saved ✓') })
    } catch {
      setNote({ save: t("Couldn't save") })
    }
    setTimeout(() => setNote({}), 1600)
  }

  // Check 3 words: 3 positions, typed from the paper; the words go away first
  async function startTest() {
    let all = words
    if (!all) {
      if (!(await ask('test your recovery words'))) return
      try {
        all = await fetchWords()
      } catch {
        return
      }
    }
    if (!all || all.length !== 24) return
    conceal()
    const chosen = new Set<number>()
    while (chosen.size < 3) chosen.add(Math.floor(Math.random() * all.length))
    setQuiz({ all, positions: [...chosen].sort((a, b) => a - b) })
  }

  // From the room list's "Check 3 words": the check opens once the page knows how to ask
  const checkAsked = useRef(false)
  useEffect(() => {
    if (intent !== 'check' || kind === 'unknown' || checkAsked.current) return
    checkAsked.current = true
    startTest().catch(() => {})
  }, [intent, kind]) // eslint-disable-line react-hooks/exhaustive-deps

  const checked = me ? backupCheckedAt(me.key) : null
  const seen = reminders.shownAt(me?.key)
  const shown = words !== null
  const minutes = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0')

  return (
    <Page title={t('Recovery words')}>
      <View style={{ paddingHorizontal: 20, gap: 6 }}>
        <Heading>{t('Your 24 words')}</Heading>
        <T size={14} muted lineHeight={20}>
          {t(
            'They are your account and the only way back into it. Anyone with them can be you on Capy, so keep them on paper or in a note only you can open, never in a screenshot.'
          )}
        </T>
      </View>
      <View
        style={{
          flexDirection: 'row',
          gap: 8,
          paddingHorizontal: 20,
          marginTop: 12,
          flexWrap: 'wrap'
        }}
      >
        {/* where the person is on the path (0.0.4): not saved yet, shown here, checked */}
        {checked ? (
          <Chip label={t('Checked {time}', { time: ago(checked) })} kind='ok' />
        ) : seen ? (
          <Chip label={t('Shown {time}', { time: ago(seen) })} />
        ) : (
          <Chip label={t('Not saved yet|words')} kind='warn' />
        )}
        <Widest
          shown={shown ? 1 : 0}
          variants={[
            <Chip key='a' label={t('Hidden after 60 s')} />,
            <Chip key='b' label={t('Hiding in {time}', { time: shown ? minutes : '0:60' })} />
          ]}
        />
      </View>

      <Card style={{ marginTop: 12 }}>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <Eyebrow>{t('Recovery') + ' · ' + t('24 words')}</Eyebrow>
          {/* the name, and in its place while the words show, Hide words (the box keeps its size) */}
          <Widest
            shown={shown ? 1 : 0}
            stretch={false}
            style={{ alignSelf: 'center', alignItems: 'flex-end' }}
            variants={[
              <T key='who' size={12} mono muted>
                {me ? me.name || t('you') : ''}
              </T>,
              <Pressable
                key='hide'
                accessibilityRole='button'
                onPress={conceal}
                hitSlop={10}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
              >
                <Icon name='eye-off' size={14} color={theme.accent} />
                <T size={13} weight={600} color={theme.accent}>
                  {t('Hide words')}
                </T>
              </Pressable>
            ]}
          />
        </View>
        <View
          accessibilityLabel={t('Your 24 recovery words')}
          style={{ marginTop: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}
        >
          {(words || PLACEHOLDER).map((item, index) => (
            <View
              key={index}
              style={{
                width: '32.2%',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                minHeight: 32,
                paddingVertical: 6,
                paddingHorizontal: 8,
                borderRadius: 9,
                backgroundColor: theme.surface2,
                borderWidth: 1,
                borderColor: theme.border
              }}
            >
              <T size={10} mono faint style={{ width: 16, opacity: shown ? 1 : 0.35 }}>
                {pad(index + 1)}
              </T>
              {typeof item === 'string' ? (
                <T size={13} mono selectable={false} numberOfLines={1} style={{ flexShrink: 1 }}>
                  {item}
                </T>
              ) : (
                <View
                  accessibilityElementsHidden
                  importantForAccessibility='no-hide-descendants'
                  style={{
                    height: 9,
                    width: item * 8,
                    borderRadius: 5,
                    backgroundColor: theme.text4,
                    opacity: 0.28
                  }}
                />
              )}
            </View>
          ))}
        </View>
        {shown ? null : (
          <View
            pointerEvents='box-none'
            style={{
              position: 'absolute',
              top: 30,
              bottom: 0,
              start: 0,
              end: 0,
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            {captured ? (
              <CaptureNote
                text={t(
                  'Your screen is being recorded or shared, so your words stay hidden until it stops.'
                )}
              />
            ) : shot ? (
              <CaptureNote
                warn
                text={t(
                  'A screenshot was taken while your words showed. If it has them, delete it from Photos, then from Recently Deleted.'
                )}
              />
            ) : null}
            {kind === 'unknown' || captured ? null : kind === null ? (
              <HoldButton
                icon='eye'
                label={t('Hold to reveal')}
                accessibilityLabel={t('Hold to reveal the 24 words')}
                onHold={show}
              />
            ) : (
              <Button
                kind='primary'
                icon={kind === 'face' ? 'face' : 'finger'}
                label={revealLabel(kind)}
                onPress={show}
              />
            )}
          </View>
        )}
      </Card>

      <Note style={{ marginTop: 12 }}>
        {(checked
          ? t('You checked these {time}.', { time: ago(checked) })
          : t('Not checked yet.')) +
          ' ' +
          t(
            'They hide again after 60 seconds, and at once when Capy goes to the background. Capy cannot reset them for you.'
          )}
      </Note>

      {/* Copy and Save are there from the start, off until the words show (the two the same
          width, stacked when a language's labels don't fit side by side); the warning keeps its
          place, unseen until then (the desktop's is-off), so nothing below them moves */}
      <View style={{ paddingHorizontal: 16, marginTop: 12, gap: 10 }}>
        <ButtonRow>
          {canCopy ? (
            <Button
              small
              icon='copy'
              label={note.copy || t('Copy words')}
              said={note.copy ? { key: note.copy } : 'Copy words'}
              also={['Copy words', 'Copied ✓', "Couldn't copy"]}
              disabled={!shown}
              onPress={copy}
            />
          ) : null}
          <Button
            small
            icon='download'
            label={note.save || t('Save as a text file')}
            said={note.save ? { key: note.save } : 'Save as a text file'}
            also={['Save as a text file', 'Saved ✓', "Couldn't save"]}
            disabled={!shown}
            onPress={save}
          />
        </ButtonRow>
        {/* what the copy did: on this phone, for a minute (its line keeps its place) */}
        <T
          size={12.5}
          color={theme.text3}
          style={{ minHeight: 17 }}
          accessibilityLiveRegion='polite'
        >
          {note.line || ''}
        </T>
        <View
          style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', opacity: shown ? 1 : 0 }}
          accessibilityElementsHidden={!shown}
          importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
        >
          <Icon name='warn' size={16} color={theme.warning} />
          <T size={12.5} color={theme.text2} style={{ flex: 1 }}>
            {t(WARNING)}
          </T>
        </View>
      </View>

      {quiz ? (
        <Quiz
          all={quiz.all}
          positions={quiz.positions}
          onDone={() => {
            if (me) markBackupChecked(me.key)
          }}
          onClose={() => setQuiz(null)}
        />
      ) : (
        <View style={{ paddingHorizontal: 16, marginTop: 12 }}>
          <Button kind='ghost' wide label={t('Check 3 words')} onPress={startTest} />
        </View>
      )}

      {/* M4·g: keep the words on one device (1.0.12, c9) */}
      <GroupHeader>{t('Keep the words on one device')}</GroupHeader>
      <Group>
        <Cell
          icon='logout'
          title={t('Forget the words on this device')}
          subtitle={
            other
              ? t('Adding devices and Recovery then need {other} or your paper.', {
                  other: other.name
                })
              : t('Adding devices and Recovery then need your paper.')
          }
          chevron
          onPress={() => setForgetting(true)}
        />
      </Group>
      <ConfirmSheet
        visible={forgetting}
        title={t('Forget the words on this device?')}
        body={[
          t(
            'Capy first makes this device a key of its own from the words, then removes the words from this phone. You stay signed in, and your rooms stay as they are.'
          ),
          other
            ? t(
                'After this, adding a device or recovering the account needs {other}, which keeps the words, or your paper.',
                { other: other.name }
              )
            : t('After this, adding a device or recovering the account needs your paper.')
        ]}
        warning={t(
          'Without your 24 words on paper or on another device, nobody can bring this account back. Not even us.'
        )}
        check={other ? null : t('I have my 24 words on paper')}
        confirmLabel={t('Forget them here')}
        danger
        busy={forgetBusy}
        onClose={() => setForgetting(false)}
        onConfirm={() => {
          setForgetBusy(true)
          conceal()
          bus
            .request(
              { type: 'forget-words-here' },
              (m) => m.type === 'identity' && m.me?.words === false,
              {
                timeout: 60000
              }
            )
            .catch(() => {})
            .finally(() => {
              setForgetBusy(false)
              setForgetting(false)
            })
        }}
      />
    </Page>
  )
}

// Three words typed from the paper, checked against the words (the desktop's startTest): the
// primary says what's missing until it can check (Type 3 words → Type 2 more → Type 1 more → Check)
function Quiz({
  all,
  positions,
  onDone,
  onClose
}: {
  all: string[]
  positions: number[]
  onDone: () => void
  onClose: () => void
}) {
  const theme = useTheme()
  const [typed, setTyped] = useState<string[]>(positions.map(() => ''))
  const [result, setResult] = useState<{ right: number; marks: boolean[] } | null>(null)
  const passed = result !== null && result.right === positions.length
  const missing = typed.filter((word) => !word.trim()).length

  function check() {
    const marks = positions.map((position, i) => typed[i].trim().toLowerCase() === all[position])
    const right = marks.filter(Boolean).length
    setResult({ right, marks })
    if (right === positions.length) {
      onDone()
      setTimeout(onClose, 2200)
    }
  }

  return (
    <Card style={{ marginTop: 16, gap: 12 }}>
      <View>
        <T size={17} weight={700}>
          {t('Check 3 words')}
        </T>
        <T size={13} muted>
          {t(
            'Type these three from your paper. Nothing here says whether a word is on the list, only whether it’s yours.'
          )}
        </T>
      </View>
      {positions.map((position, i) => {
        const mark = result?.marks[i]
        return (
          <View
            key={position}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              minHeight: 48,
              paddingHorizontal: 12,
              borderRadius: theme.android ? 8 : 12,
              borderWidth: 1,
              borderColor:
                mark === undefined ? theme.borderStrong : mark ? theme.successBorder : theme.danger,
              backgroundColor: theme.surface2
            }}
          >
            <T size={12} mono faint style={{ width: 20 }}>
              {pad(position + 1)}
            </T>
            <TextInput
              value={typed[i]}
              onChangeText={(value) => {
                setTyped((before) => before.map((word, at) => (at === i ? value : word)))
                setResult(null)
              }}
              autoCapitalize='none'
              autoCorrect={false}
              autoComplete='off'
              spellCheck={false}
              importantForAutofill='no'
              accessibilityLabel={t('Word {number}', { number: position + 1 })}
              selectionColor={theme.accent}
              style={{
                flex: 1,
                fontFamily: fonts.mono500,
                fontSize: 15,
                color: theme.text,
                paddingVertical: 10
              }}
            />
            {mark === undefined ? null : (
              <Icon
                name={mark ? 'check' : 'x'}
                size={18}
                color={mark ? theme.success : theme.danger}
              />
            )}
          </View>
        )
      })}
      {result ? (
        <T size={13} color={passed ? theme.success : theme.danger} accessibilityLiveRegion='polite'>
          {passed
            ? t('These 3 words match. Check the other 21 too.')
            : t(
                '{count} of 3 right. Reveal the words and check your paper before you rely on it.',
                {
                  count: result.right
                }
              )}
        </T>
      ) : null}
      <ButtonRow gap={10}>
        <Button label={t('Cancel')} kind='quiet' onPress={onClose} />
        <Button
          label={t(CHECK_LABELS[missing] || 'Check')}
          said={{ key: CHECK_LABELS[missing] || 'Check' }}
          also={CHECK_LABELS.map((key) => ({ key }))}
          kind='primary'
          onPress={check}
          disabled={passed || missing > 0}
        />
      </ButtonRow>
    </Card>
  )
}
