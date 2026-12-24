import { useCallback, useEffect, useState } from 'react'
import { AppState, View } from 'react-native'
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'
import { Button, Cell, Chip, Group, GroupHeader, Icon, Switch, T, confirm } from '../../ui'
import { useTheme } from '../../theme/theme'
import { lang, t } from '../../i18n'
import { get, set, usePref } from './prefs'
import { Card, Note, Page } from './parts/Page'
import { ChoiceSheet } from './parts/ChoiceSheet'
import { ModelCard, type CardState } from './parts/ModelCard'
import { ReadAloud } from './parts/ReadAloud'
import { ram, size } from './parts/sizes'
import * as ai from '../../ai'
import { CAPTION_LANGUAGES, labelOf } from '../../ai/captions'
import { modelRows, targetOf } from '../chat/lib/translateRules'
import {
  KINDS,
  MODELS,
  diskOf,
  recommendedOf,
  sizeOf,
  verdictOf,
  type Kind,
  type Model
} from '../../ai/models'
import { hasModel, language, lastReading, measure, picked, setTranscribing } from '../../ai/state'
import { pick, refresh } from '../../ai/worklet'
import * as readAloud from '../../ai/readAloud'
import { readerStopped } from '../../ai/pictures'

const KEEP_AWAKE = 'capy-ai-download'

const SPEECH = [{ id: 'auto', label: 'Detect automatically' }, ...CAPTION_LANGUAGES]

export default function Notes() {
  const theme = useTheme()
  const state = ai.useAi()
  const transcribe = usePref('transcribe') === true
  const autoMinutes = usePref('autoMinutes') !== false
  const findings = usePref('suggestFindings') !== false
  const questions = usePref('suggestQuestions') !== false
  const captions = usePref('captions') === true
  const speech = (usePref('speechLanguage') as string) || language()
  const captionTo = (usePref('captionLanguage') as string) || 'off'
  usePref('asrModel')
  usePref('llmModel')
  const [reading, setReading] = useState(lastReading())
  const [usedBytes, setUsed] = useState<number | null>(null)
  const [picking, setPicking] = useState<'speech' | 'captions' | 'messages' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const route = useRoute<any>()
  const need = typeof route.params?.model === 'string' ? route.params.model : null
  const [scrollY, setScrollY] = useState<number | null>(null)
  const translateTo = usePref('translateTo')

  const look = useCallback(() => {
    measure().then(setReading)
    ai.used().then(setUsed)
  }, [])
  useFocusEffect(
    useCallback(() => {
      refresh().catch(() => {})
      look()
      const sub = AppState.addEventListener('change', (next) => {
        if (next === 'active') look()
      })
      return () => sub.remove()
    }, [look])
  )

  const here = KINDS.map((kind) => state.kinds[kind].downloaded.join()).join('|')
  useEffect(() => {
    ai.used().then(setUsed)
  }, [here, state.known])

  // iOS suspends the worklet in the background and QVAC's download waits there until Capy is back
  const voiceComing = !!readAloud.useReadAloud().coming
  const coming = KINDS.some((kind) => state.kinds[kind].coming) || !!state.nmtComing || voiceComing
  useEffect(() => {
    if (!coming) return
    activateKeepAwakeAsync(KEEP_AWAKE).catch(() => {})
    return () => {
      deactivateKeepAwake(KEEP_AWAKE).catch(() => {})
      look()
    }
  }, [coming, look])

  const asrHere = hasModel('asr')
  const llmHere = hasModel('llm')
  useEffect(() => {
    if (state.known && !asrHere && transcribe) set('transcribe', false)
  }, [state.known, asrHere, transcribe])

  function cardOf(model: Model): CardState {
    const kind = state.kinds[model.kind]
    const here = kind.downloaded.includes(model.id)
    return {
      here,
      inUse: here && picked(model.kind)?.id === model.id,
      coming: kind.coming === model.id,
      percentage: kind.coming === model.id ? kind.percentage : null,
      bytes: kind.coming === model.id ? kind.bytes : null,
      waiting: kind.coming === model.id && kind.waiting,
      queued: kind.coming === model.id && kind.queued,
      failed: kind.failed === model.id ? kind.error : null,
      verdict: verdictOf(model, reading, state.history[model.id], state.history),
      disk: diskOf(model, reading),
      recommended:
        MODELS[model.kind].length > 1 &&
        recommendedOf(model.kind, reading, state.history)?.id === model.id,
      busy: !!kind.coming && kind.coming !== model.id
    }
  }

  async function download(model: Model) {
    setProblem(null)
    const card = cardOf(model)
    if (!card.disk.ok) return
    if (model.terms && !(await acceptTerms(model.terms))) return
    if (card.verdict === 'heavy' || card.verdict === 'closed' || card.verdict === 'bigger') {
      const yes = await confirm({
        title: t('Download {model} anyway?', { model: model.name }),
        message:
          (card.verdict === 'heavy'
            ? t('Needs more memory than this phone has')
            : card.verdict === 'bigger'
              ? t('Heavier than a model that closed Capy on this phone')
              : t('Capy closed while it loaded on this phone')) +
          '\n\n' +
          t('It may not load, or Capy may close while it does.'),
        action: t('Download')
      })
      if (!yes) return
    }
    ai.download(model.kind, model.id).catch((err: any) => {
      if (err?.cancelled) return
      if (err?.unavailable) setProblem(t('This build of Capy can’t transcribe yet.'))
    })
  }

  async function removeModel(model: Model) {
    const yes = await confirm({
      title: t('Remove {model} from this phone?', { model: model.name }),
      message: t('Its {size} come back to the phone. Download it again any time.', {
        size: size(sizeOf(model))
      }),
      action: t('Remove'),
      destructive: true
    })
    if (!yes) return
    try {
      await ai.remove(model.kind, model.id)
    } catch (err: any) {
      setProblem(t("Couldn't remove it: {reason}", { reason: t(String(err?.message || '')) }))
    }
    look()
  }

  async function removeAll() {
    const yes = await confirm({
      title: t('Remove every model from this phone?'),
      message: t(
        'Every transcription, notes, search and translation model goes, with what QVAC kept to download them: {size} come back to the phone. Your notes and transcripts stay.',
        { size: size(usedBytes) }
      ),
      action: t('Remove all'),
      destructive: true
    })
    if (!yes) return
    try {
      await ai.removeAll()
    } catch (err: any) {
      setProblem(t("Couldn't remove it: {reason}", { reason: t(String(err?.message || '')) }))
    }
    look()
  }

  const kindCards = (kind: Kind) =>
    MODELS[kind].map((model) => (
      <ModelCard
        key={model.id}
        model={model}
        state={cardOf(model)}
        onPick={() => pick(kind, model.id)}
        onDownload={() => download(model)}
        onCancel={() => ai.cancelDownload(kind)}
        onRemove={() => removeModel(model)}
      />
    ))

  const ios = reading?.platform === 'ios'
  const measured = reading
    ? ios
      ? reading.allowance
        ? t('This phone has {total} of memory; Capy may use {allowance} of it now.', {
            total: ram(reading.total),
            allowance: ram(reading.allowance)
          })
        : t('This phone has {total} of memory; iOS sets Capy no limit here.', {
            total: ram(reading.total)
          })
      : t('This phone has {total} of memory; {available} of it is free now.', {
          total: ram(reading.total),
          available: ram(reading.available)
        })
    : t('Capy can’t read this phone’s memory')

  return (
    <Page title={t('Notes & AI')} scrollTo={need ? scrollY : null}>
      <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 20, marginTop: 4 }}>
        <Chip label={t('On this phone')} kind='ok' />
      </View>
      <Note style={{ marginTop: 8 }}>
        {t('Transcripts and minutes of your calls, written on this phone.')}
      </Note>

      <GroupHeader>{t('In calls')}</GroupHeader>
      <Group>
        <Cell
          icon='mic'
          title={t('Transcribe my voice in calls')}
          subtitle={
            asrHere
              ? t('Off, the room still sees when you talk, but not what you say.')
              : t('Download a transcription model below to turn this on.')
          }
          right={
            <Switch
              value={asrHere && transcribe}
              disabled={!asrHere}
              label={t('Transcribe my voice in calls')}
              onValueChange={(on) => setTranscribing(on)}
            />
          }
        />
        <Cell
          icon='doc'
          title={t('Show captions in calls')}
          subtitle={t('Each sentence on screen as it’s said, translated if you like.')}
          right={
            <Switch
              value={captions}
              label={t('Show captions in calls')}
              onValueChange={(on) => set('captions', on)}
            />
          }
        />
        <Cell
          icon='globe'
          title={t('Translate captions to')}
          value={captionTo === 'off' ? t('Off, as they’re said') : labelOf(captionTo)}
          chevron
          onPress={() => setPicking('captions')}
        />
      </Group>
      <View
        style={{
          flexDirection: 'row',
          gap: 8,
          alignItems: 'flex-start',
          paddingHorizontal: 20,
          marginTop: 10
        }}
      >
        <Icon name='batt' size={16} color={theme.warning} />
        <T size={12.5} color={theme.text3} style={{ flex: 1 }} lineHeight={17}>
          {t(
            'Transcribing runs on this phone while you talk: it uses the battery and warms the phone, so it is off until you turn it on. Transcribing sends no audio anywhere; only its text goes to the room.'
          )}
        </T>
      </View>

      <GroupHeader>{t('After calls')}</GroupHeader>
      <Group>
        <Cell
          icon='ai'
          title={t('Write the minutes when a call ends')}
          subtitle={
            llmHere
              ? t(
                  'When a call ends and Capy is open, this phone writes your own minutes, then gets the suggestions and the chapters ready. If the room has no minutes yet, yours are shared with it. Nothing in them becomes a task or a decision until someone adds it.'
                )
              : t('Download a minutes model below to turn this on.')
          }
          right={
            <Switch
              value={llmHere && autoMinutes}
              disabled={!llmHere}
              label={t('Write the minutes when a call ends')}
              onValueChange={(on) => set('autoMinutes', on)}
            />
          }
        />
        <Cell
          icon='flag'
          title={t('Find decisions and tasks')}
          subtitle={t('After a call, in its notes. You add each one.')}
          right={
            <Switch
              value={llmHere && findings}
              disabled={!llmHere}
              label={t('Find decisions and tasks')}
              onValueChange={(on) => set('suggestFindings', on)}
            />
          }
        />
        <Cell
          icon='info'
          title={t('Find questions nobody answered')}
          subtitle={t('When a call ends, the questions left open.')}
          right={
            <Switch
              value={llmHere && questions}
              disabled={!llmHere}
              label={t('Find questions nobody answered')}
              onValueChange={(on) => set('suggestQuestions', on)}
            />
          }
        />
      </Group>
      <Note style={{ marginTop: 10 }} size={12.5}>
        {t(
          'This phone writes nothing during a call, and only while Capy is open: not while the phone saves its battery, is low and unplugged, or is warm, unless you tap “Write the notes now” in a call’s notes. Catch me up, the live summary and the suggestions during a call come from a computer in the room.'
        )}
      </Note>

      <GroupHeader>{t('Models')}</GroupHeader>
      <Note style={{ marginTop: 2 }}>{t('Models download once and run on this phone.')}</Note>
      <Card style={{ marginTop: 10, gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <Icon name='smartphone' size={16} color={theme.text3} />
          <T size={13} color={theme.text2} style={{ flex: 1 }} accessibilityLiveRegion='polite'>
            {measured}
          </T>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <Icon name='download' size={16} color={theme.text3} />
          <T size={13} color={theme.text2} style={{ flex: 1 }}>
            {usedBytes === 0
              ? t('No model is on this phone yet; {free} is free.', {
                  free: size(reading?.free ?? 0)
                })
              : t('The models take {used} on this phone; {free} is free.', {
                  used: size(usedBytes ?? 0),
                  free: size(reading?.free ?? 0)
                })}
          </T>
        </View>
        {reading?.simulator ? (
          <T size={12} muted>
            {t('A simulator: QVAC runs no notes model here, only on a phone.')}
          </T>
        ) : null}
      </Card>

      <GroupHeader>{t('Transcription model')}</GroupHeader>
      {kindCards('asr')}
      <Group>
        <Cell
          icon='globe'
          title={t('The language I speak')}
          subtitle={t('Picking yours is more accurate than detecting it.')}
          value={speech === 'auto' ? t('Detect automatically') : labelOf(speech)}
          chevron
          onPress={() => setPicking('speech')}
        />
      </Group>

      <GroupHeader>{t('Minutes model')}</GroupHeader>
      {kindCards('llm')}
      <Note style={{ marginTop: 8 }} size={12.5}>
        {t(
          'On a phone the notes models read 4,096 tokens at a time: a long call is written in parts, then put together.'
        )}
      </Note>

      <GroupHeader>{t('Search & ask model')}</GroupHeader>
      {kindCards('embed')}
      <Note style={{ marginTop: 8 }} size={12.5}>
        {t(
          'Asking about a room’s calls needs this model and a minutes model. It never runs during a call.'
        )}
      </Note>

      <GroupHeader>{t('Text reading model')}</GroupHeader>
      {kindCards('ocr')}
      <Note style={{ marginTop: 8 }} size={12.5}>
        {t(
          'With it, Capy reads the pictures in your rooms while it is open and no call is on, and search finds their words.'
        )}
      </Note>
      {hasModel('ocr') && readerStopped() ? (
        <Note style={{ marginTop: 6 }} size={12.5} color={theme.warning}>
          {t(
            'Capy closed twice while it read pictures, so it stopped reading them. Remove the model and download it again to try once more.'
          )}
        </Note>
      ) : null}

      <TranslationModels
        captionTo={captionTo}
        need={need}
        onMessages={() => setPicking('messages')}
        onPlace={setScrollY}
      />

      <ReadAloud />

      {problem ? (
        <Note style={{ marginTop: 12 }} color={theme.danger}>
          {problem}
        </Note>
      ) : null}
      <Note style={{ marginTop: 14 }} size={12.5}>
        {t(
          'Keep Capy open while a model downloads: on a phone the download waits while Capy is in the background. Downloads come over Wi‑Fi or your plan, from QVAC’s peer-to-peer network; nothing goes to a server.'
        )}
      </Note>
      <View style={{ paddingHorizontal: 16, marginTop: 14 }}>
        <Button
          kind='danger'
          icon='trash'
          label={t('Remove all models from this phone')}
          disabled={coming}
          onPress={removeAll}
        />
      </View>

      <ChoiceSheet
        visible={picking === 'speech'}
        title={t('The language I speak')}
        options={SPEECH.map((language) => ({
          value: language.id,
          label: language.id === 'auto' ? t(language.label) : language.label
        }))}
        value={speech}
        onPick={(value) => {
          set('speechLanguage', value)
          setPicking(null)
        }}
        onClose={() => setPicking(null)}
      />
      <ChoiceSheet
        visible={picking === 'captions'}
        title={t('Translate captions to')}
        options={[
          { value: 'off', label: t('Off, as they’re said') },
          ...CAPTION_LANGUAGES.map((language) => ({ value: language.id, label: language.label }))
        ]}
        value={captionTo}
        onPick={(value) => {
          set('captionLanguage', value)
          setPicking(null)
        }}
        onClose={() => setPicking(null)}
      />
      <ChoiceSheet
        visible={picking === 'messages'}
        title={t('Translate messages to')}
        options={[
          {
            value: 'app',
            label: t("The app's language"),
            sub: labelOf(targetOf(null, lang, LANGUAGE_IDS))
          },
          ...CAPTION_LANGUAGES.map((language) => ({ value: language.id, label: language.label }))
        ]}
        value={typeof translateTo === 'string' ? translateTo : 'app'}
        onPick={(value) => {
          set('translateTo', value === 'app' ? null : value)
          setPicking(null)
        }}
        onClose={() => setPicking(null)}
      />
    </Page>
  )
}

async function acceptTerms(kind: 'llama' | 'gemma') {
  const all = get('modelTerms') || {}
  if (all[kind] === true) return true
  const yes = await confirm(
    kind === 'llama'
      ? {
          title: t('Download Llama 3.2 1B?'),
          message:
            t(
              'Llama 3.2 is licensed under the Llama 3.2 Community License, Copyright © Meta Platforms, Inc. All Rights Reserved.'
            ) +
            '\n\n' +
            t('Downloading it means you accept that license and its Acceptable Use Policy.'),
          action: t('Accept and download'),
          foot: 'Built with Llama'
        }
      : {
          title: t('Turn on asking about calls?'),
          message:
            t(
              'Asking about a room’s calls uses EmbeddingGemma, a model by Google that downloads once and runs on this phone. Gemma is provided under and subject to the Gemma Terms of Use found at ai.google.dev/gemma/terms.'
            ) +
            '\n\n' +
            t('Using it means you accept those terms and the Gemma Prohibited Use Policy.'),
          action: t('Accept')
        }
  )
  if (yes) set('modelTerms', { ...all, [kind]: true })
  return yes
}

const LANGUAGE_IDS = CAPTION_LANGUAGES.map((language) => language.id)
const FLASH_MS = 1600

function TranslationModels({
  captionTo,
  need,
  onMessages,
  onPlace
}: {
  captionTo: string
  need: string | null
  onMessages: () => void
  onPlace: (y: number) => void
}) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const state = ai.useAi()
  const picked = usePref('translateTo')
  const messagesTo = targetOf(picked, lang, LANGUAGE_IDS)
  const targets = [messagesTo, ...(captionTo !== 'off' ? [captionTo] : [])]
  const all = modelRows(targets, LANGUAGE_IDS, need)
  const names = all.map((row) => row.model)
  const key = names.join()
  useEffect(() => {
    ai.nmtStatus(names).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const [lit, setLit] = useState<string | null>(null)
  const known = !!(need && state.nmt[need])
  useEffect(() => {
    if (!need || !known) return
    setLit(need)
    const timer = setTimeout(() => {
      setLit(null)
      navigation.setParams({ model: undefined })
    }, FLASH_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [need, known])
  const rows = all.filter((row) => state.nmt[row.model])
  return (
    <View onLayout={(event) => onPlace(event.nativeEvent.layout.y)}>
      <GroupHeader>{t('Translation models')}</GroupHeader>
      <Note size={12.5}>
        {t(
          'Captions in calls and messages are translated on this phone with Mozilla’s Bergamot models (MPL 2.0), one for each way. A text in another language goes through English, so it needs its model into English as well. Nothing downloads by itself.'
        )}
      </Note>
      <T
        size={12.5}
        color={theme.accent}
        accessibilityRole='link'
        style={{ marginHorizontal: 20, marginTop: 4 }}
        onPress={() => navigation.navigate('settings.Licenses', { focus: 'BERGAMOT_*' })}
      >
        {t('Read its license')}
      </T>
      <Group style={{ marginTop: 10 }}>
        <Cell
          icon='languages'
          title={t('Translate messages to')}
          value={typeof picked === 'string' ? labelOf(picked) : t("The app's language")}
          chevron
          onPress={onMessages}
        />
      </Group>
      <Group style={{ marginTop: 10 }}>
        {rows.length === 0 ? (
          <Cell title={t('Checking…')} />
        ) : (
          rows.map((row) => {
            const info = state.nmt[row.model]
            const language = labelOf(row.code)
            const label =
              row.side === 'to'
                ? t('From English · to {language}', { language })
                : t('From {language}, through English', { language })
            const comingHere = state.nmtComing === row.model
            const failed = state.nmtError?.model === row.model ? state.nmtError.message : null
            const status = comingHere
              ? t('Downloading') +
                ' · ' +
                t('{percent}% of {size}', {
                  percent: Math.floor(state.nmtPercent || 0),
                  size: size(info.size)
                })
              : failed
                ? t("Couldn't download it: {reason}", { reason: t(failed) })
                : info.cached
                  ? t('Downloaded') + ' · ' + size(info.size)
                  : t('Not downloaded') + ' · ' + size(info.size)
            const both = row.side === 'to' && row.code === messagesTo && row.code === captionTo
            return (
              <Cell
                key={row.model}
                title={label}
                subtitle={both ? t('For your messages and captions') + ' · ' + status : status}
                left={
                  lit === row.model ? (
                    <View
                      accessibilityElementsHidden
                      importantForAccessibility='no-hide-descendants'
                      style={{
                        width: 4,
                        height: 30,
                        borderRadius: 2,
                        backgroundColor: theme.accent
                      }}
                    />
                  ) : undefined
                }
                right={
                  comingHere ? (
                    <Button
                      small
                      icon='x'
                      said='Cancel'
                      also={['Download', 'Try again', 'Remove']}
                      label={t('Cancel')}
                      onPress={() => ai.cancelNmt()}
                    />
                  ) : info.cached ? (
                    <Button
                      small
                      kind='quiet'
                      icon='trash'
                      said='Remove'
                      also={['Download', 'Try again', 'Cancel']}
                      label={t('Remove')}
                      accessibilityLabel={t('Remove') + ': ' + label}
                      onPress={() => ai.nmtRemove(row.model).catch(() => {})}
                    />
                  ) : (
                    <Button
                      small
                      kind='primary'
                      icon='download'
                      said={failed ? 'Try again' : 'Download'}
                      also={['Download', 'Try again', 'Cancel', 'Remove']}
                      label={failed ? t('Try again') : t('Download')}
                      accessibilityLabel={
                        row.side === 'from'
                          ? t('Download the model from {language}', { language })
                          : t('Download') + ': ' + label
                      }
                      disabled={!!state.nmtComing}
                      onPress={() => ai.nmtDownload(row.model).catch(() => {})}
                    />
                  )
                }
              />
            )
          })
        )}
      </Group>
    </View>
  )
}
