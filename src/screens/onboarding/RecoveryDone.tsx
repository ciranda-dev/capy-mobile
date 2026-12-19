// M4·e · Recovery · Done (the desktop's onboarding.js restored): you're in, this phone keeps the 24
// words now, and where the rooms come from. When another device on the list keeps the words too, a
// row says so (its place is kept until the worker lists them). The first run stays open until Open
// Capy (hold.ts, taken by Restore when it sent the words)
import { useEffect } from 'react'
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { Button, StageTile, StatusRow, type Said } from '../../ui'
import { t } from '../../i18n'
import { useMe } from '../../store/me'
import { useDevices } from '../settings/deviceList'
import { Frame, Quest } from './Frame'
import { flow, releaseRecovery } from './flow'
import * as reminders from '../../store/reminders'

export function RecoveryDone() {
  const navigation = useNavigation<any>()
  const { me } = useMe()
  const devices = useDevices()
  const others = (devices || []).filter((device) => !device.me)
  const from = others.slice().sort((a, b) => (b.seen || 0) - (a.seen || 0))[0]
  const words = others.find((device) => device.words)
  const text: Said = from
    ? {
        key: 'This device keeps your 24 words now. Your rooms come from {name} as soon as it is open.',
        vars: { name: from.name }
      }
    : flow.fresh
      ? 'You went on without your other devices. When one of them comes online, its rooms join you here.'
      : 'This device keeps your 24 words now. Your rooms come from your other devices as soon as one is open.'
  // Leaving this card any way lets the app open
  useEffect(() => () => releaseRecovery(), [])
  // the words were typed here: the path after the first run starts with them done (0.0.4, item 16;
  // Restore says so first, this is for an identity that came in while another screen was up)
  useEffect(() => reminders.start(me?.key, 'done'), [me?.key])
  const open = () => {
    releaseRecovery()
    if (!me?.name) navigation.replace('onboarding.Name')
  }
  return (
    <Frame
      say={
        flow.fresh
          ? 'All set! You’re in on this device.'
          : 'You’re in! This device keeps your 24 words now.'
      }
    >
      <Quest
        eyebrow='Recovery · Done'
        steps={3}
        done={3}
        title={me?.name ? { key: 'You’re in, {name}', vars: { name: me.name } } : 'You’re in'}
        text={text}
        textAlso={[
          'You went on without your other devices. When one of them comes online, its rooms join you here.',
          'This device keeps your 24 words now. Your rooms come from your other devices as soon as one is open.'
        ]}
        actions={<Button kind='primary' xl wide label={t('Open Capy')} onPress={open} />}
      >
        <StageTile
          kind='ok'
          glyph='key'
          line={t('Keeps your 24 words')}
          sub={t('This device')}
          style={{ marginTop: 14 }}
        />
        <View style={{ opacity: words ? 1 : 0 }} accessibilityElementsHidden={!words}>
          <StatusRow
            icon='devices'
            title={t('Your 24 words are on 2 devices: this one and {name}.', {
              name: words?.name || ''
            })}
            line={t(
              'Keep them on one? Settings → Recovery words → Forget the words on this device, on either.'
            )}
          />
        </View>
      </Quest>
    </Frame>
  )
}
