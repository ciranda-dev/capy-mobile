// M3·d · This device was removed from your account (the desktop's onboarding/link.js removedStep):
// another device of yours removed this one, and Capy erased what it kept of the account here. It
// says who and when (the worker's device-removed), then the two ways back in, Link lit (the other
// devices are the ones "still" signed in), and Create a new identity, quiet
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { Button, ChoiceRow } from '../../ui'
import { t } from '../../i18n'
import { Frame, Quest } from './Frame'
import { flow, resetFlow } from './flow'
import { dateOf } from './linking'

export function Removed({ onLeave }: { onLeave?: () => void }) {
  const navigation = useNavigation<any>()
  const date = dateOf(flow.removedAt ?? Date.now())
  const by = flow.removedBy
  const text = by
    ? {
        key: '{name} removed it on {date}. Capy erased what it kept of your account here.',
        vars: { name: by, date }
      }
    : {
        key: 'Another of your devices removed it on {date}. Capy erased what it kept of your account here.',
        vars: { date }
      }
  // Gone from the welcome once a way in is picked: it said what happened
  const leave = (screen: string) => {
    flow.removed = false
    flow.erased = false
    resetFlow()
    onLeave?.()
    navigation.navigate(screen)
  }
  return (
    <Frame say='Another of your devices removed this one, so Capy erased your account here. Nothing else was touched.'>
      <Quest
        eyebrow='Removed · Start again'
        steps={0}
        done={0}
        title='This device was removed from your account'
        text={text}
        actions={
          <Button
            kind='quiet'
            wide
            label={t('Create a new identity')}
            onPress={() => leave('onboarding.Name')}
          />
        }
      >
        <View style={{ marginTop: 14 }}>
          <ChoiceRow
            icon='devices'
            title={t('Link to my account')}
            line={t(
              'Use a device where you’re still signed in. Your 24 words stay where they are.'
            )}
            lit
            onPress={() => leave('onboarding.Link')}
          />
          <ChoiceRow
            icon='key'
            title={t('Recovery')}
            line={t(
              'Only if you can’t open Capy on any of your devices. You’ll need your 24 words.'
            )}
            onPress={() => leave('onboarding.RecoveryWarn')}
          />
        </View>
      </Quest>
    </Frame>
  )
}
