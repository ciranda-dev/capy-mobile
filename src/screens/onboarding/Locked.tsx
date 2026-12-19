// no Link here: the worker reads sealed words before a linked device's file, so it would land here again
import { useState } from 'react'
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { Button, ChoiceRow, T } from '../../ui'
import { t } from '../../i18n'
import * as bus from '../../worker/bus'
import { Frame, Quest } from './Frame'
import { resetFlow } from './flow'

export function Locked() {
  const navigation = useNavigation<any>()
  const [trying, setTrying] = useState(false)
  const [still, setStill] = useState(false)
  const leave = (screen: string) => {
    resetFlow()
    navigation.navigate(screen)
  }
  const retry = async () => {
    if (trying) return
    setTrying(true)
    setStill(false)
    try {
      const reply = await bus.request({ type: 'open-words' }, 'identity', { timeout: 20000 })
      setStill(reply.state === 'none')
    } catch {
      setStill(true)
    } finally {
      setTrying(false)
    }
  }
  return (
    <Frame say='I couldn’t open your words on this phone. Type them and you’re back in.'>
      <Quest
        eyebrow='Sign in · Your words'
        steps={0}
        done={0}
        title='Your words didn’t open on this phone'
        text='Capy keeps your 24 words sealed by this phone’s keychain, and this time it didn’t open them. Type your 24 words to sign in again: your rooms come back with them.'
        actions={
          <View style={{ gap: 6 }}>
            <Button
              wide
              label={t(trying ? 'Trying…' : 'Try again')}
              disabled={trying}
              onPress={retry}
            />
            <Button
              kind='quiet'
              wide
              label={t('Create a new identity')}
              onPress={() => leave('onboarding.Name')}
            />
          </View>
        }
      >
        <View style={{ marginTop: 14 }}>
          <ChoiceRow
            icon='key'
            title={t('Recovery')}
            line={t('Type your 24 words. They’re sealed on this phone again.')}
            lit
            onPress={() => leave('onboarding.Restore')}
          />
        </View>
        {still ? (
          <T
            size={13.5}
            muted
            lineHeight={19}
            style={{ marginTop: 10 }}
            accessibilityLiveRegion='polite'
          >
            {t('The keychain still didn’t open them. Use Recovery with your 24 words.')}
          </T>
        ) : null}
      </Quest>
    </Frame>
  )
}
