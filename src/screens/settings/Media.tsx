// Audio & video, the desktop's views/settings/media.js as a phone has it (spec §2: one sound route
// and a camera flip instead of device menus): the microphone's test (its level, from the media
// area's preview), and where a call's camera and sound go. 1.0.17: the voice filter left Capy (a
// product of its own), so voice messages and calls go as the microphone hears them, and nothing
// here sends the worker 'voice-filter' or 'voice-try' (a 1.0.17 worker answers neither). Each part
// says so when this build can't do it yet. 1.0.20 (background-effects.md §8a): Background in calls,
// the call area's Background sheet (call/parts/BackgroundSheet.tsx) with Add allowed; this page
// opens no camera, so the sheet's foot says where the pick shows (the lobby). 0.0.11
// (handset-mode.md §1): In calls · Handset mode, on by default, or Not available on a phone with no
// proximity sensor, as the native module says.
import { useCallback, useRef, useState } from 'react'
import { View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Button, Cell, Group, GroupHeader, Icon, T } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import * as media from '../../media'
import * as background from '../../media/background'
import { handsetBuild, useHasProximity } from '../../media/handset'
import { BackgroundSheet } from '../call/parts/BackgroundSheet'
import { Note, Page } from './parts/Page'
import { SwitchCell } from './Notifications'

// Handset mode's subtitle, which its switch reads as its hint too (handset-mode.md §5)
const handsetWords = () =>
  t(
    'Held to your ear, the call goes to the earpiece and the screen turns off. Away from it, the sound goes back to what you picked.'
  )

export default function Media() {
  const theme = useTheme()
  const [testing, setTesting] = useState(false)
  const [level, setLevel] = useState(0)
  const [micProblem, setMicProblem] = useState<string | null>(null)
  const preview = useRef<media.Preview | null>(null)
  const pick = background.usePick()
  const [backdropSheet, setBackdropSheet] = useState(false)
  const backdrop = background.supported()
  // 0.0.11: whether this phone has a proximity sensor, as the native module says (null until then)
  const sensor = useHasProximity()

  const stopTest = useCallback(() => {
    preview.current?.close()
    preview.current = null
    setTesting(false)
    setLevel(0)
  }, [])
  // Leaving the page stops the microphone
  useFocusEffect(useCallback(() => () => stopTest(), [stopTest]))

  async function testMic() {
    if (testing) return stopTest()
    setMicProblem(null)
    try {
      if (!(await media.requestMic())) {
        setMicProblem(t('Capy can’t use the microphone. Allow it in Settings.'))
        return
      }
      const open = await media.openPreview({ camera: false })
      preview.current = open
      open.onLevel((value) => setLevel(value))
      setTesting(true)
    } catch {
      setMicProblem(t("Couldn't open the microphone."))
    }
  }

  return (
    <Page title={t('Audio & video')}>
      <GroupHeader first>{t('Microphone')}</GroupHeader>
      <Note>{t('What the people in your calls hear.')}</Note>
      {media.available() ? (
        <View style={{ paddingHorizontal: 16, marginTop: 12, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Button
              small
              icon='mic'
              label={testing ? t('Stop') : t('Test your mic')}
              onPress={testMic}
            />
            <View
              accessible
              accessibilityRole='progressbar'
              accessibilityLabel={t('Microphone level')}
              accessibilityValue={{ min: 0, max: 100, now: Math.round(level * 100) }}
              style={{
                flex: 1,
                height: 8,
                borderRadius: 4,
                backgroundColor: theme.surface2,
                overflow: 'hidden'
              }}
            >
              <View
                style={{
                  width: `${Math.round(level * 100)}%`,
                  height: 8,
                  backgroundColor: theme.success
                }}
              />
            </View>
          </View>
          <T size={13} color={micProblem ? theme.danger : theme.text3}>
            {micProblem || t('Speak, and the bar moves with your voice.')}
          </T>
        </View>
      ) : (
        <Note style={{ marginTop: 8 }} color={theme.text4}>
          {t('This build of Capy can’t use the microphone yet.')}
        </Note>
      )}

      <GroupHeader>{t('Camera')}</GroupHeader>
      <Note>{t('Calls start with the front camera; flip it in the call.')}</Note>
      {/* blur or a picture behind you, in calls only; a phone that can't run it says so */}
      <Group>
        {backdrop ? (
          <Cell
            icon='backdrop'
            title={t('Background in calls')}
            value={t(background.labelOf(pick))}
            chevron
            onPress={() => setBackdropSheet(true)}
          />
        ) : (
          <View accessible accessibilityState={{ disabled: true }}>
            <Cell
              icon='backdrop'
              title={t('Background in calls')}
              subtitle={t('This phone can’t run the background effect yet.')}
              value={t('Not available')}
            />
          </View>
        )}
      </Group>
      <Note style={{ marginTop: 10 }}>
        {t(
          'Blurs your room or puts a picture behind you, on this phone, before your picture goes out. It can miss what you hold or what’s close to you. Calls only: photos and video messages go as the camera sees them.'
        )}
      </Note>
      {/* 0.0.11: held to the ear, the earpiece and the screen off (handset-mode.md §1). Shown once
          the native module said whether this phone has the sensor; a build without handset mode
          shows nothing of it */}
      {handsetBuild() && sensor !== null ? (
        <>
          <GroupHeader>{t('In calls')}</GroupHeader>
          <Group>
            {sensor ? (
              <SwitchCell
                prefKey='handsetMode'
                icon='ear'
                title={t('Handset mode')}
                subtitle={handsetWords()}
                hint={handsetWords()}
              />
            ) : (
              <View accessible accessibilityState={{ disabled: true }}>
                <Cell
                  icon='ear'
                  title={t('Handset mode')}
                  subtitle={t('This phone has no proximity sensor.')}
                  value={t('Not available')}
                />
              </View>
            )}
          </Group>
          {sensor ? (
            <Note style={{ marginTop: 10 }}>
              {t(
                'The proximity sensor is read on this phone only, while a call is on, and nothing of it is kept or sent.'
              )}
            </Note>
          ) : null}
        </>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          gap: 8,
          alignItems: 'center',
          paddingHorizontal: 20,
          marginTop: 14
        }}
      >
        <Icon name='speaker' size={16} color={theme.text4} />
        <T size={12.5} faint style={{ flex: 1 }}>
          {t(
            'In a call, the sound goes to the earpiece, the speaker or your headphones: pick it in the call.'
          )}
        </T>
      </View>
      {backdrop ? (
        <BackgroundSheet
          visible={backdropSheet}
          onClose={() => setBackdropSheet(false)}
          inSettings
        />
      ) : null}
    </Page>
  )
}
