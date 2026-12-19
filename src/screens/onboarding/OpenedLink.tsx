// A capy:// link the system opened Capy with (1.0.12, M1·k; the desktop's electron/link.js and
// onboarding.js takeDeviceLink): a device link while nobody is signed in here goes into Link to my
// account's field; on a phone that is signed in it opens nothing, and a sheet says why (to add this
// phone to another account, log out first; to add a device to this one, Add a device here). A room's
// invite link (capy://join/…) opens the Join screen with the invite in the field once someone is
// signed in; nothing is joined until the person presses Join. capy://dev/… is the dev builds' own
// (Navigator.tsx). The link itself is never logged. Mounted once by App.tsx
import { useEffect, useState } from 'react'
import { Linking, View } from 'react-native'
import { Button, Sheet, T } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { getMe, snapshot } from '../../store/me'
import { navigate } from '../../navigation'
import { deviceLinkOf, isDeviceLink, parseInvite } from '../../lib/invite'
import { flow } from './flow'

export function OpenedLink() {
  const theme = useTheme()
  const [already, setAlready] = useState(false)
  useEffect(() => {
    const open = (url: string | null) => {
      if (!url || /^capy:\/\/dev\//i.test(url)) return
      if (isDeviceLink(url)) {
        if (getMe()) {
          setAlready(true)
          return
        }
        const link = deviceLinkOf(url)
        // 0.0.4 C3: with sealed words here that didn't open, a link would land on their screen
        // again at the next start (onboarding/Locked.tsx offers Recovery instead)
        if (!link || snapshot().state === 'linking' || snapshot().wordsLocked) return
        flow.link = link
        navigate('onboarding.Link')
        return
      }
      const invite = parseInvite(url)
      if (invite && getMe()) navigate('rooms.New', { mode: 'join', invite })
    }
    Linking.getInitialURL()
      .then(open)
      .catch(() => {})
    const sub = Linking.addEventListener('url', ({ url }) => open(url))
    return () => sub.remove()
  }, [])
  return (
    <Sheet visible={already} onClose={() => setAlready(false)}>
      <View style={{ gap: 10, paddingHorizontal: 4, paddingBottom: 6 }}>
        <T size={20} weight={700} lineHeight={26} accessibilityRole='header'>
          {t('This phone is already signed in')}
        </T>
        <T size={14.5} color={theme.text2} lineHeight={20}>
          {t(
            'This link adds a device to an account. To add this phone to another account, log out first; to add a device to this one, open Settings → Devices → Add a device.'
          )}
        </T>
        <Button
          kind='primary'
          wide
          label={t('OK')}
          onPress={() => setAlready(false)}
          style={{ marginTop: 8 }}
        />
      </View>
    </Sheet>
  )
}
