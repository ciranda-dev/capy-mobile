import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { Button, Cell, Group, GroupHeader, T, confirm } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { get, set, usePref } from '../prefs'
import { Note } from './Page'
import { ChoiceSheet } from './ChoiceSheet'
import { size } from './sizes'
import { labelOf } from '../../../ai/captions'
import { measure } from '../../../ai/state'
import * as readAloud from '../../../ai/readAloud'
import { VOICE, VOICES, VOICE_LANGUAGES, voicesOf } from '../../../ai/voices'

const SAMPLES: Record<string, string> = {
  en: 'This is how Capy reads your minutes aloud.',
  pt: 'É assim que o Capy lê as suas atas em voz alta.',
  es: 'Así es como Capy lee tus actas en voz alta.',
  ar: 'هكذا يقرأ Capy محاضر اجتماعاتك بصوت عالٍ.'
}

export function ReadAloud() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const { voice, coming, error } = readAloud.useReadAloud()
  const voices = voicesOf(usePref('readAloudVoices'))
  const [choosing, setChoosing] = useState<string | null>(null)
  useEffect(() => {
    readAloud.speechStatus().catch(() => {})
    measure().catch(() => {})
  }, [])
  const heavy = readAloud.fits() === 'heavy'
  const status = coming
    ? coming.waiting
      ? t("Still looking for the model's source…")
      : t('Downloading') +
        ' · ' +
        t('{percent}% of {size}', {
          percent: Math.floor(coming.percentage || 0),
          size: size(VOICE.size)
        })
    : !voice
      ? error
        ? t(error)
        : t('Checking…')
      : voice.cached
        ? error
          ? t(error)
          : t('Downloaded') + ' · ' + size(VOICE.size)
        : heavy
          ? t('Needs more memory than this phone has')
          : error
            ? t("Couldn't download it: {reason}", { reason: t(error) })
            : t('Not downloaded') + ' · ' + size(VOICE.size)
  const voiceLabel = (id: string) =>
    id[0] === 'F'
      ? t('Female voice {n}', { n: VOICES.indexOf(id) + 1 })
      : t('Male voice {n}', { n: VOICES.indexOf(id) - 4 })
  return (
    <View>
      <GroupHeader>{t('Read aloud')}</GroupHeader>
      <Note size={12.5}>
        {t(
          'Listen to the minutes, a recap or a message in a voice made on this phone, with Supertone’s Supertonic 3 (OpenRAIL-M). Nothing downloads by itself.'
        )}
      </Note>
      <T
        size={12.5}
        color={theme.accent}
        accessibilityRole='link'
        style={{ marginHorizontal: 20, marginTop: 4 }}
        onPress={() => navigation.navigate('settings.Licenses', { focus: VOICE.id })}
      >
        {t('Read its license')}
      </T>
      <Group style={{ marginTop: 10 }}>
        <Cell
          icon='speaker'
          title={t('Supertonic 3 · 31 languages')}
          subtitle={status}
          right={
            coming ? (
              <Button
                small
                icon='x'
                said='Cancel'
                also={['Download', 'Try again', 'Remove']}
                label={t('Cancel')}
                onPress={readAloud.cancelDownload}
              />
            ) : voice?.cached ? (
              <Button
                small
                kind='quiet'
                icon='trash'
                said='Remove'
                also={['Download', 'Try again', 'Cancel']}
                label={t('Remove')}
                onPress={() => readAloud.removeVoice().catch(() => {})}
              />
            ) : !voice && error ? (
              <Button
                small
                icon='download'
                said='Try again'
                also={['Download', 'Cancel', 'Remove']}
                label={t('Try again')}
                onPress={() => readAloud.speechStatus().catch(() => {})}
              />
            ) : voice && !heavy ? (
              <Button
                small
                kind='primary'
                icon='download'
                said={error ? 'Try again' : 'Download'}
                also={['Download', 'Try again', 'Cancel', 'Remove']}
                label={error ? t('Try again') : t('Download')}
                onPress={async () => {
                  if (await acceptVoiceTerms()) readAloud.downloadVoice().catch(() => {})
                }}
              />
            ) : undefined
          }
        />
      </Group>
      {voice?.cached ? (
        <Group style={{ marginTop: 10 }}>
          {VOICE_LANGUAGES.map((code) => {
            const language = labelOf(code)
            return (
              <Cell
                key={code}
                title={language}
                value={voiceLabel(voices[code])}
                chevron
                accessibilityLabel={t('Voice for {language}', { language })}
                onPress={() => setChoosing(code)}
                right={
                  <Button
                    small
                    kind='quiet'
                    icon='play'
                    label={t('Play a sample')}
                    accessibilityLabel={t('Play a sample in {language}', { language })}
                    onPress={() =>
                      readAloud.read(SAMPLES[code], language, { language: code, secure: false })
                    }
                  />
                }
              />
            )
          })}
        </Group>
      ) : null}
      <ChoiceSheet
        visible={choosing !== null}
        title={choosing ? t('Voice for {language}', { language: labelOf(choosing) }) : ''}
        options={VOICES.map((id) => ({ value: id, label: voiceLabel(id) }))}
        value={choosing ? voices[choosing] : ''}
        onPick={(value) => {
          if (choosing) set('readAloudVoices', { ...voices, [choosing]: value })
          setChoosing(null)
        }}
        onClose={() => setChoosing(null)}
      />
    </View>
  )
}

async function acceptVoiceTerms() {
  const all = get('modelTerms') || {}
  if (all.supertonic === true) return true
  const yes = await confirm({
    title: t('Download Supertonic 3?'),
    message: t(
      'Supertonic 3 is under the BigScience Open RAIL-M License. Downloading it means you accept that license and its use restrictions, among them: don’t use its voice to impersonate anyone, and say it is machine-made when you share what it reads.'
    ),
    action: t('Accept and download')
  })
  if (yes) set('modelTerms', { ...all, supertonic: true })
  return yes
}
