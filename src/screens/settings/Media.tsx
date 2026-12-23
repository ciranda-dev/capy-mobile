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

const noiseWords = () =>
  t('Takes out typing, fans and traffic around you, on this phone, before your voice goes out.')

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
  const sensor = useHasProximity()

  const stopTest = useCallback(() => {
    preview.current?.close()
    preview.current = null
    setTesting(false)
    setLevel(0)
  }, [])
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
      {media.available() ? (
        <Group>
          {media.noiseSupported() ? (
            <SwitchCell
              prefKey='noiseSuppression'
              icon='mic'
              title={t('Noise suppression')}
              subtitle={noiseWords()}
              hint={noiseWords()}
            />
          ) : (
            <View accessible accessibilityState={{ disabled: true }}>
              <Cell
                icon='mic'
                title={t('Noise suppression')}
                subtitle={t('This build of Capy can’t run noise suppression.')}
                value={t('Not available')}
              />
            </View>
          )}
        </Group>
      ) : null}

      <GroupHeader>{t('Camera')}</GroupHeader>
      <Note>{t('Calls start with the front camera; flip it in the call.')}</Note>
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
