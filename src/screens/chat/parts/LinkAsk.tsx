// "Open this link?" (1.0.12, 16h; the phone's M11·a/b; the desktop's ui/link-ask.js): a link from a
// message (its text or its preview card) asks before the browser opens it, showing the address as
// the browser gets it: the host in bold, the whole address under it, both left to right. A host
// written in another alphabet or mixing alphabets warns what it reads as, asks every time and opens
// only with Open anyway (danger). "Don't ask again" turns the question off on this phone (Settings
// → Privacy & security → "Ask before opening links" turns it back on). Only http and https open;
// a secure room has no links (6.3), so nothing there comes here.
import { useEffect, useState } from 'react'
import { Linking, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Button, CheckRow, Sheet, T, Warning } from '../../../ui'
import { get as pref, set as setPref } from '../../settings/prefs'
import { describeLink, looksLikeAnother, type LinkInfo } from '../lib/linkHost'

type Asking = { info: LinkInfo; answer: (yes: boolean) => void }
let host: ((asking: Asking | null) => void) | null = null
// Opens `href` in the browser, asking first unless "Don't ask again" said not to (a lookalike always
// asks). Resolves true when it opened
export function openLink(href: string): Promise<boolean> {
  const info = describeLink(href)
  if (!info) return Promise.resolve(false)
  const go = () =>
    Linking.openURL(info.href).then(
      () => true,
      () => false
    )
  if (!looksLikeAnother(info) && pref('askBeforeLinks') === false) return go()
  if (!host) return Promise.resolve(false)
  return new Promise((resolve) => {
    let done = false
    host?.({
      info,
      answer: (yes) => {
        if (done) return
        done = true
        host?.(null)
        if (yes) go().then(resolve)
        else resolve(false)
      }
    })
  })
}

export function LinkAskHost() {
  const theme = useTheme()
  const [asking, setAsking] = useState<Asking | null>(null)
  const [shown, setShown] = useState<Asking | null>(null)
  const [again, setAgain] = useState(false)
  useEffect(() => {
    host = setAsking
    return () => {
      host = null
    }
  }, [])
  useEffect(() => {
    if (asking) {
      setShown(asking)
      setAgain(false)
    }
  }, [asking])
  if (!shown) return null
  const { info } = shown
  const lookalike = looksLikeAnother(info)
  const close = () => shown.answer(false)
  return (
    <Sheet visible={asking !== null} onClose={close}>
      <View style={{ gap: 12, paddingHorizontal: 4, paddingBottom: 6 }}>
        <T size={20} weight={700} lineHeight={26} accessibilityRole='header'>
          {t('Open this link?')}
        </T>
        <View
          accessible
          accessibilityLabel={t('Opens {host}', { host: info.host })}
          style={{
            padding: 12,
            borderRadius: 14,
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.border,
            gap: 4
          }}
        >
          <T size={16} weight={700} style={{ writingDirection: 'ltr' }} numberOfLines={2}>
            {info.host}
          </T>
          <T size={12.5} mono color={theme.text3} selectable style={{ writingDirection: 'ltr' }}>
            {info.href}
          </T>
        </View>
        {lookalike ? (
          <Warning
            text={
              info.mixed
                ? t(
                    'This address mixes letters from different alphabets, as sites that imitate another do. It reads as {name}.',
                    { name: info.shown }
                  )
                : t(
                    'This address has letters from outside the Latin alphabet. It reads as {name}: check it is the site you expect.',
                    { name: info.shown }
                  )
            }
          />
        ) : null}
        <T size={14.5} color={theme.text2} lineHeight={20}>
          {t('It opens in your browser, and the site sees your address.')}
        </T>
        {lookalike ? null : (
          <CheckRow label={t('Don’t ask again')} value={again} onChange={setAgain} />
        )}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
          <Button label={t('Cancel')} kind='quiet' onPress={close} style={{ flex: 1 }} shrink />
          <Button
            label={lookalike ? t('Open anyway') : t('Open')}
            kind={lookalike ? 'danger' : 'primary'}
            icon={lookalike ? undefined : 'share'}
            onPress={() => {
              if (again && !lookalike) setPref('askBeforeLinks', false)
              shown.answer(true)
            }}
            style={{ flex: 1 }}
            shrink
          />
        </View>
        {lookalike ? null : (
          <T size={12} color={theme.text4} lineHeight={17}>
            {t('Settings → Privacy & security turns it back on.') +
              ' ' +
              t('Capy opens only web links, http and https.')}
          </T>
        )}
      </View>
    </Sheet>
  )
}
