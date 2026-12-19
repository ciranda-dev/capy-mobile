import { useEffect } from 'react'
import { Pressable, View } from 'react-native'
import { useIsFocused, useNavigation } from '@react-navigation/native'
import { Button, Screen, Spinner, T, TopBar } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { cancelJoin, useJoining } from '../../store/rooms'

const TUCK_AFTER = 10 * 1000

export function WaitingScreen() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const focused = useIsFocused()
  const joining = useJoining()
  useEffect(() => {
    if (!joining && focused && navigation.canGoBack()) navigation.goBack()
  }, [joining, focused, navigation])
  useEffect(() => {
    if (!focused) return
    const timer = setTimeout(() => {
      if (navigation.canGoBack()) navigation.goBack()
    }, TUCK_AFTER)
    return () => clearTimeout(timer)
  }, [focused, navigation])
  const still = joining?.still
  return (
    <Screen>
      <TopBar back={t('Rooms')} title={t('Joining a room')} />
      <View
        accessibilityRole='summary'
        accessibilityLiveRegion='polite'
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 36,
          gap: 8
        }}
      >
        <Spinner size={56} />
        <T size={18} weight={700} align='center' style={{ marginTop: 12 }}>
          {still
            ? t('Still waiting for a member to let you in')
            : t('Waiting for a member’s Capy to let you in')}
        </T>
        <T size={14.5} muted align='center'>
          {t(
            'You’re in as soon as a member’s Capy is online. You can close this: the room shows up in your list when you’re in.'
          )}
        </T>
        <T size={12} muted align='center' style={{ marginTop: 8 }}>
          {t('Keep Capy open: in the background the ask pauses and goes on when you come back.')}
        </T>
        <Button
          small
          kind='primary'
          label={t('Wait in the background')}
          style={{ marginTop: 14 }}
          onPress={() => navigation.canGoBack() && navigation.goBack()}
        />
        <Pressable
          accessibilityRole='button'
          onPress={cancelJoin}
          hitSlop={6}
          style={({ pressed }) => ({
            minHeight: 36,
            justifyContent: 'center',
            paddingHorizontal: 12,
            backgroundColor: pressed ? theme.rowPressed : 'transparent'
          })}
        >
          <T size={14} weight={600} color={theme.danger}>
            {t('Cancel joining')}
          </T>
        </Pressable>
      </View>
    </Screen>
  )
}
