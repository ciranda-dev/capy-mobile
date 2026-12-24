import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Avatar, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import type { Me } from '../../../store/me'
import * as background from '../../../media/background'
import { media } from '../media'
import { stage } from './colors'
import { EffectPill } from './EffectPill'

export function LobbyPreview({
  me,
  pick,
  cameraOn,
  micOn,
  failed,
  unavailable,
  effectStopped,
  cameraBlocked,
  onBackground,
  onFlip,
  onMic,
  onCamera
}: {
  me: Me | null
  pick: background.BackgroundPick
  cameraOn: boolean
  micOn: boolean
  failed: boolean
  unavailable: boolean
  effectStopped: boolean
  cameraBlocked: boolean
  onBackground: () => void
  onFlip: () => void
  onMic: () => void
  onCamera: () => void
}) {
  const theme = useTheme()
  const meText = me ? t('{name} (you)', { name: me.name || '#' + me.tag }) : ''
  return (
    <View
      style={{
        marginTop: 8,
        marginHorizontal: 16,
        height: 300,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: stage.tileBorder,
        backgroundColor: cameraOn ? stage.previewB : stage.tile,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        overflow: 'hidden'
      }}
    >
      {cameraOn && !failed ? (
        <media.SelfView
          style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}
          fit='cover'
        />
      ) : null}
      <Avatar name={me?.name || me?.tag || '?'} look={me?.look ?? 0} photo={me?.photo} size={64} />
      <T size={14} color={stage.sub} align='center' style={{ paddingHorizontal: 24 }}>
        {cameraOn
          ? unavailable
            ? t('Calls need a newer build of Capy')
            : failed
              ? t("Couldn't open the camera.")
              : meText
          : effectStopped
            ? t(
                'The background effect couldn’t keep up on this phone. Nothing went out without it.'
              )
            : cameraBlocked
              ? t('Capy can’t use the camera. Allow it in Settings.')
              : t('Your camera is off')}
      </T>
      {cameraOn && !unavailable && background.supported() ? (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Background: {mode}', { mode: t(background.labelOf(pick)) })}
          onPress={onBackground}
          style={{
            position: 'absolute',
            top: 12,
            start: 12,
            width: 40,
            height: 40,
            borderRadius: theme.android ? 20 : 12,
            backgroundColor: 'rgba(0,0,0,0.4)',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Icon name='backdrop' color='#ffffff' />
        </Pressable>
      ) : null}
      {cameraOn ? (
        <View
          pointerEvents='none'
          style={{
            position: 'absolute',
            top: 60,
            start: 12,
            end: 12,
            alignItems: 'flex-start'
          }}
        >
          <EffectPill />
        </View>
      ) : null}
      {cameraOn ? (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Switch camera')}
          onPress={onFlip}
          style={{
            position: 'absolute',
            top: 12,
            end: 12,
            width: 40,
            height: 40,
            borderRadius: theme.android ? 20 : 12,
            backgroundColor: 'rgba(0,0,0,0.4)',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Icon name='flip' color='#ffffff' />
        </Pressable>
      ) : null}
      <View style={{ position: 'absolute', bottom: 12, flexDirection: 'row', gap: 10 }}>
        <Toggle
          on={micOn}
          icon='mic'
          offIcon='mic-off'
          label={micOn ? t('Turn off microphone') : t('Turn on microphone')}
          onPress={onMic}
        />
        <Toggle
          on={cameraOn}
          icon='video'
          offIcon='video-off'
          label={cameraOn ? t('Turn off camera') : t('Turn on camera')}
          onPress={onCamera}
        />
      </View>
    </View>
  )
}

function Toggle({
  on,
  icon,
  offIcon,
  label,
  onPress
}: {
  on: boolean
  icon: string
  offIcon: string
  label: string
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        width: 54,
        height: 54,
        borderRadius: 27,
        backgroundColor: on ? stage.button : stage.off,
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      <Icon name={on ? icon : offIcon} color={on ? stage.buttonText : stage.offText} />
    </Pressable>
  )
}
