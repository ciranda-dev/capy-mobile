import { useEffect, useState } from 'react'
import { Linking, View } from 'react-native'
import { Button, Sheet, T, confirm } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { getMe, snapshot, subscribe } from '../../store/me'
import * as lock from '../../lock/state'
import { navigate } from '../../navigation'
import { contactLinkOf, deviceLinkOf, isDeviceLink, parseInvite } from '../../lib/invite'
import { openContactLink } from '../rooms/actions'
import { flow } from './flow'

export function OpenedLink() {
  const theme = useTheme()
  const [already, setAlready] = useState(false)
  useEffect(() => {
    let later: string | null = null
    // a link only asks once someone is signed in and Capy is unlocked; sending waits for their yes
    const askLater = () => {
      if (!later || !getMe() || lock.snapshot().locked) return
      const link = later
      later = null
      confirm({
        title: t('Send a contact request?'),
        message: t('They get your name, and you can write to each other once they accept.'),
        action: t('Send request')
      }).then((yes) => yes && openContactLink(link))
    }
    const offMe = subscribe(askLater)
    const offLock = lock.subscribe(askLater)
    const open = (url: string | null | undefined) => {
      if (!url || /^capy:\/\/dev\//i.test(url)) return
      if (isDeviceLink(url)) {
        if (getMe()) {
          setAlready(true)
          return
        }
        const link = deviceLinkOf(url)
        if (!link || snapshot().state === 'linking' || snapshot().wordsLocked) return
        flow.link = link
        navigate('onboarding.Link')
        return
      }
      const contact = contactLinkOf(url)
      if (contact) {
        later = contact
        askLater()
        return
      }
      const invite = parseInvite(url)
      if (invite && getMe()) navigate('rooms.New', { mode: 'join', invite })
    }
    Linking.getInitialURL()
      .then(open)
      .catch(() => {})
    const sub = Linking.addEventListener('url', ({ url }) => open(url))
    return () => {
      sub.remove()
      offMe()
      offLock()
    }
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
