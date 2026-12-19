// M4·a · Recovery, the warning before any word is asked (the desktop's onboarding/link.js
// recoveryWarning): Keet's rule and what Capy really does. Recovery is the only place the 24 words
// are typed (or read from the saved file by the worker); Link is the usual way, a real option here
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../theme/theme'
import { Button, StatusRow } from '../../ui'
import { t } from '../../i18n'
import { Frame, Quest } from './Frame'

export function RecoveryWarn() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  return (
    <Frame say='Recovery is for when no device of yours can open Capy. Read this first; no rush.'>
      <Quest
        eyebrow='Recovery · Before you start'
        steps={3}
        done={1}
        title='Recovery'
        text='Use Recovery only if you can’t open Capy on any of your devices. If you can, go back and choose Link to my account: your 24 words then stay on paper.'
        actions={
          <View style={{ gap: 6 }}>
            <Button
              kind='primary'
              xl
              wide
              label={t('Continue to my 24 words')}
              onPress={() => navigation.navigate('onboarding.Restore')}
            />
            <Button
              wide
              label={t('Link instead')}
              onPress={() => navigation.navigate('onboarding.Link')}
            />
            <Button kind='quiet' wide label={t('Back')} onPress={() => navigation.goBack()} />
          </View>
        }
      >
        <View style={{ marginTop: 12 }}>
          <StatusRow
            icon='info'
            tone={theme.accent}
            title={t('What it does')}
            line={t(
              'It signs this device in with your 24 words and keeps them here. It doesn’t sign out your other devices and doesn’t replace anything.'
            )}
          />
          <StatusRow
            icon='devices'
            tone={theme.success}
            title={t('Where your rooms come from')}
            line={t(
              'Another device of yours that still has your account, as soon as one is open. If none is left, you start with no rooms, and their people would have to invite you again.'
            )}
          />
        </View>
      </Quest>
    </Frame>
  )
}
