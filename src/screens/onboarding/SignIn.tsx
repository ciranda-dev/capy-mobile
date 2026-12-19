// M1·b · How do you want to sign in? (the desktop's onboarding/link.js signIn): the two ways in for
// someone who already uses Capy. Link is the usual one: the device that keeps the 24 words shows a
// code, and they stay where they are. Recovery is for when no device of theirs opens Capy any more.
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { Button, Chip, ChoiceRow, Fit, T } from '../../ui'
import { t } from '../../i18n'
import { Frame, Quest } from './Frame'

export function SignIn() {
  const navigation = useNavigation<any>()
  return (
    <Frame say='Already use Capy? Link this device to your account: your words stay where they are.'>
      <Quest
        eyebrow='Sign in · Pick a way'
        steps={0}
        done={0}
        title='How do you want to sign in?'
        actions={<Button kind='quiet' wide label={t('Back')} onPress={() => navigation.goBack()} />}
      >
        <Fit
          style={{ marginTop: 6, marginBottom: 12 }}
          show='The usual way is to link: you keep your 24 words on one device and on paper.'
          render={(text) => (
            <T size={14.5} muted lineHeight={20}>
              {text}
            </T>
          )}
        />
        <View>
          <ChoiceRow
            icon='devices'
            title={t('Link to my account')}
            line={t(
              'Use a device where you’re already signed in. Your 24 words stay where they are.'
            )}
            lit
            pill={<Chip label={t('Usual')} kind='accent' small />}
            onPress={() => navigation.navigate('onboarding.Link')}
          />
          <ChoiceRow
            icon='key'
            title={t('Recovery')}
            line={t(
              'Only if you can’t open Capy on any of your devices. You’ll need your 24 words.'
            )}
            onPress={() => navigation.navigate('onboarding.RecoveryWarn')}
          />
        </View>
      </Quest>
    </Frame>
  )
}
