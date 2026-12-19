// The cover a log out holds the app under (NEXT-ROUND-MOBILE-0.0.4 item 13; the desktop's 1.0.17
// views/leaving.js, the splash awake over the whole window): the capybara on the theme's background,
// what is happening and what stays, over everything but the lock (App.tsx mounts it), with nothing
// under it reachable (no back, no tab bar, no swipe: it takes every touch, and Android's back is
// held). It comes LATER ms after the confirm's tap (src/lib/leaving.ts) and lifts once the worker
// says nobody is signed in, over the first screen. Its quiet line says when it takes longer than
// usual; the worker's error turns it into a card: what went wrong in its words, that nothing went,
// Back to Capy and Try again.
import { useEffect } from 'react'
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../theme/theme'
import { t } from '../i18n'
import { again, back, useLeaving, type Leaving } from '../store/leaving'
import { T } from './Text'
import { Button } from './Button'
import { CapyLogo } from './Capy'

const where = () => t('on this phone')

// What the cover says, for each way of leaving (the desktop's COPY, with "on this phone")
export function copyOf(kind: Leaving['kind']) {
  if (kind === 'logout') {
    return {
      status: t('Logging out…'),
      sub: t('Your rooms stay here for when you log in again.'),
      slow: t('Taking longer than usual…'),
      failed: t('Couldn’t log out'),
      safe: t('You’re still logged in {where}.', { where: where() })
    }
  }
  if (kind === 'erase') {
    return {
      status: t('Erasing this account’s copy {where}…', { where: where() }),
      sub: t('Your rooms stay with the people in them and on your other devices.'),
      slow: t(
        'Taking longer than usual. If Capy is cut short, it finishes this at its next start.'
      ),
      failed: t('Couldn’t erase this phone’s copy'),
      safe: t('Nothing was removed and you’re still logged in {where}.', { where: where() })
    }
  }
  return {
    status: t('Leaving your account {where}…', { where: where() }),
    sub: t('This device’s copy is being erased. Your account stays on your other devices.'),
    slow: t('Taking longer than usual. If Capy is cut short, it finishes this at its next start.'),
    failed: t('Couldn’t log out'),
    safe: t('Nothing was removed and you’re still logged in {where}.', { where: where() })
  }
}

export function LeavingCover() {
  const leaving = useLeaving()
  const on = !!leaving
  // Android's back does nothing while one is under way (the cover itself has no way out)
  useEffect(() => {
    if (!on) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true)
    return () => sub.remove()
  }, [on])
  if (!leaving || leaving.phase === 'busy') return null
  return <Cover leaving={leaving} />
}

function Cover({ leaving }: { leaving: Leaving }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const words = copyOf(leaving.kind)
  const failed = leaving.phase === 'failed'
  return (
    <View
      accessibilityViewIsModal
      // every touch stops here: nothing under it can be reached while it is up
      onStartShouldSetResponder={() => true}
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: theme.bg,
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 24,
          paddingHorizontal: 28,
          gap: 14
        }
      ]}
    >
      <CapyLogo size={96} />
      {failed ? (
        <View
          accessibilityRole='alert'
          style={{
            alignSelf: 'stretch',
            marginTop: 6,
            padding: 18,
            borderRadius: 18,
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.border,
            gap: 10
          }}
        >
          <T size={20} weight={700} lineHeight={26} accessibilityRole='header'>
            {words.failed}
          </T>
          <T size={14.5} color={theme.text2} lineHeight={20}>
            {/* the worker's sentences are keys of the dictionaries too */}
            {t(leaving.message || 'Something went wrong. Try again.')}
          </T>
          <T size={13.5} color={theme.text3} lineHeight={19}>
            {words.safe}
          </T>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
            <Button
              label={t('Back to Capy')}
              kind='quiet'
              onPress={back}
              shrink
              style={{ flex: 1 }}
            />
            <Button
              label={t('Try again')}
              kind='primary'
              onPress={again}
              shrink
              style={{ flex: 1 }}
            />
          </View>
        </View>
      ) : (
        <>
          <ActivityIndicator color={theme.text3} accessibilityElementsHidden />
          <View style={{ alignSelf: 'stretch', gap: 6 }} accessibilityLiveRegion='polite'>
            <T size={18} weight={700} align='center' lineHeight={24} accessibilityRole='header'>
              {words.status}
            </T>
            <T size={14} muted align='center' lineHeight={20}>
              {leaving.slow ? words.slow : words.sub}
            </T>
          </View>
        </>
      )}
    </View>
  )
}
