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
