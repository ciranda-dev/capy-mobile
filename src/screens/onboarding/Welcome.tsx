import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../theme/theme'
import { Button, Eyebrow, Fit, LanguageSelect, T } from '../../ui'
import { LANGUAGES, lang, t, tIn } from '../../i18n'
import { hasLegal, openLegal } from '../../legal'
import * as bus from '../../worker/bus'
import { Frame, Quest } from './Frame'
import { flow } from './flow'
import { Removed } from './Removed'
import { Locked } from './Locked'
import { useMe } from '../../store/me'

const HI = 'Hi! I’m Capy. Two short steps and you’re in.'
const REMOVED =
  'Another of your devices removed this one, so I forgot your words here. Type them again to come back.'
const NEXT = ['Pick the name people see', 'Open your first room']

export function Welcome() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  // the stack can't take a navigation while it's first mounting
  const [removed, setRemoved] = useState(flow.removed && flow.erased)
  bus.useWorker('device-removed', (message) => setRemoved(message.erased === true))
  const { wordsLocked } = useMe()
  useEffect(() => {
    if (!flow.otherWords) return
    flow.otherWords = false
    navigation.navigate('onboarding.Restore')
  }, [navigation])
  if (removed) return <Removed onLeave={() => setRemoved(false)} />
  if (wordsLocked) return <Locked />
  return (
    <Frame
      say={flow.removed ? REMOVED : HI}
      sayAlso={[flow.removed ? HI : REMOVED]}
      below={<Languages />}
    >
      <Quest
        eyebrow='Welcome · 2 short steps'
        steps={2}
        done={1}
        title='Meet privately, peer to peer.'
        titleSize={26}
        actions={
          <>
            <Button
              kind='primary'
              xl
              wide
              label={t('Get started')}
              said='Get started'
              onPress={() => navigation.navigate('onboarding.Name')}
            />
            <Button
              kind='quiet'
              wide
              label={t('I already use Capy')}
              said='I already use Capy'
              style={{ marginTop: 2 }}
              onPress={() => navigation.navigate('onboarding.SignIn')}
            />
          </>
        }
      >
        <Fit
          style={{ marginTop: 8 }}
          show='Your messages, rooms and meetings are encrypted end to end and go straight between people whenever they can. No sign-up and no account on a server: Capy makes your identity on this phone.'
          render={(text) => (
            <T size={14.5} muted lineHeight={20}>
              {text}
            </T>
          )}
        />
        <Fit
          style={{ marginTop: 14 }}
          show='What happens next'
          render={(text) => <Eyebrow color={theme.text4}>{text}</Eyebrow>}
        />
        <View style={{ marginTop: 6, gap: 2 }}>
          {NEXT.map((line) => (
            <Fit
              key={line}
              show={line}
              render={(text) => (
                <View style={{ flexDirection: 'row', gap: 8, paddingStart: 6 }}>
                  <T size={14} muted lineHeight={22}>
                    •
                  </T>
                  <T size={14} muted lineHeight={22} style={{ flex: 1 }}>
                    {text}
                  </T>
                </View>
              )}
            />
          ))}
        </View>
        {hasLegal ? <Agreement /> : null}
      </Quest>
    </Frame>
  )
}

const AGREEMENT = 'By continuing you agree to the {terms} and the {privacy}.'

function Agreement() {
  const sentence = (code: string, links: boolean) => {
    const parts = tIn(code, AGREEMENT).split(/(\{terms\}|\{privacy\})/)
    return parts.map((part, i) =>
      part === '{terms}' || part === '{privacy}' ? (
        <T
          key={i}
          size={12}
          muted
          style={{ textDecorationLine: 'underline' }}
          accessibilityRole={links ? 'link' : undefined}
          onPress={links ? () => openLegal(part === '{terms}' ? 'terms' : 'privacy') : undefined}
        >
          {tIn(code, part === '{terms}' ? 'Terms of Use' : 'Privacy Policy')}
        </T>
      ) : (
        part
      )
    )
  }
  return (
    <View style={{ flexDirection: 'row', marginTop: 12 }}>
      {LANGUAGES.map((item) => (
        <View
          key={item.code}
          style={{ width: '100%', marginEnd: '-100%', opacity: 0 }}
          accessibilityElementsHidden
          importantForAccessibility='no-hide-descendants'
          pointerEvents='none'
        >
          <T size={12} muted lineHeight={17}>
            {sentence(item.code, false)}
          </T>
        </View>
      ))}
      <View style={{ width: '100%', marginEnd: '-100%' }}>
        <T size={12} muted lineHeight={17}>
          {sentence(lang, true)}
        </T>
      </View>
    </View>
  )
}

function Languages() {
  return (
    <View style={{ marginTop: 12, marginHorizontal: 16, height: 84 }}>
      <LanguageSelect background='rgba(20,18,31,0.85)' border='#221f33' />
    </View>
  )
}
