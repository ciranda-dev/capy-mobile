// Log out (13.23; 1.0.12 c9), the desktop's settings/logout.js confirmLogout:
// on the phone that keeps the 24 words, Capy forgets them and keeps everything else; on a linked
// phone the words aren't here, so it can never come back as the same device: logging out leaves the
// account and erases what it kept (the worker erases a linked device's log out whatever it's
// asked), and the button says so, Log out and erase. keeper: the device that keeps the words.
// 0.0.4 item 13 (the desktop's 1.0.17 leaving.js): from the confirm's tap on nothing of the account
// is touched: its button turns busy at once (nothing in the sheet answers), then the cover holds the
// app until the worker says nobody is signed in (store/leaving.ts, ui/LeavingCover.tsx)
// 0.0.4 (item 16, the desktop's 1.0.17 item 11b): the words aren't shown in the first run any more,
// so on a phone whose words were never checked here (Recovery words → Check 3 words) the sheet
// offers "Save my words first", and its warning says it plainly when they were never even shown
// (src/store/reminders.ts). The tick still guards Log out either way. 1.0.20: a linked phone's
// erase takes the pictures it added for Background in calls with it; a plain Log out keeps them
// (they are this phone's, as the rooms it keeps are: the same words bring them back)
import { useEffect } from 'react'
import { useNavigation } from '@react-navigation/native'
import { t } from '../../../i18n'
import { useMe } from '../../../store/me'
import { leave, useLeaving } from '../../../store/leaving'
import * as reminders from '../../../store/reminders'
import { backupCheckedAt, forgetIdentityHere, usePref } from '../prefs'
import { eraseOwnPictures } from '../../../media/background'
import type { Device } from '../deviceList'
import { ConfirmSheet } from './ConfirmSheet'

export function LogoutSheet({
  visible,
  keeper,
  onClose
}: {
  visible: boolean
  keeper: Device | null
  onClose: () => void
}) {
  const navigation = useNavigation<any>()
  const { me } = useMe()
  const leaving = useLeaving()
  const busy = leaving?.phase === 'busy'
  // the cover took over: the sheet goes (a failure's Back to Capy finds it closed)
  const covered = !!leaving && leaving.phase !== 'busy'
  useEffect(() => {
    if (covered && visible) onClose()
  }, [covered, visible, onClose])
  const forget = (key: string) => () => {
    forgetIdentityHere(key)
    eraseOwnPictures(key)
  }
  usePref('backupChecked')
  reminders.useRecord(me?.key)
  if (me && !me.words) {
    return (
      <ConfirmSheet
        visible={visible}
        title={t('Log out?')}
        body={[
          t(
            'This device leaves your account and erases what it kept. Your account stays on your other devices.'
          )
        ]}
        warning={
          keeper
            ? t(
                'Your 24 words aren’t on this device, so it can’t come back as the same device: to use Capy here again, link it from {name}.',
                { name: keeper.name }
              )
            : t(
                'Your 24 words aren’t on this device, so it can’t come back as the same device: to use Capy here again, link it from the device that keeps your 24 words.'
              )
        }
        confirmLabel={t('Log out and erase')}
        danger
        busy={busy}
        onClose={onClose}
        onConfirm={() => leave('leave', { done: forget(me.key) })}
      />
    )
  }
  const checked = Boolean(me && backupCheckedAt(me.key))
  const neverShown = Boolean(me) && reminders.neverShown(me?.key, checked)
  const logout = () => leave('logout')
  const saveFirst = () => {
    onClose()
    navigation.navigate('settings.Recovery', { intent: 'reveal' })
  }
  return (
    <ConfirmSheet
      visible={visible}
      title={t('Log out?')}
      body={[
        t('This phone forgets the words and keeps everything else.'),
        t('Your rooms stay here and open again when you log in with the same words.')
      ]}
      warning={
        neverShown
          ? t(
              'You haven’t saved your 24 words on this phone. After Log out nothing here can open this account again until they’re typed, and nobody can reset them.'
            )
          : t('Without your 24 words, nobody can bring this account back. Not even us.')
      }
      check={t('I have my 24 words written down')}
      confirmLabel={t('Log out')}
      danger
      busy={busy}
      // never checked here: the words first, in Settings → Recovery words
      stack={
        checked
          ? undefined
          : [
              { label: t('Log out'), kind: 'danger', gated: true, onPress: logout },
              { label: t('Save my words first'), onPress: saveFirst }
            ]
      }
      onClose={onClose}
      onConfirm={logout}
    />
  )
}
