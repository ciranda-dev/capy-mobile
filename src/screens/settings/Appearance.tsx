/* global __DEV__ */
// F6 · Appearance, the desktop's views/settings/appearance.js on a phone: the theme (Dark, Light,
// System, applied at once by the foundation's ThemeProvider), the five accents ('accent' 0-4), and
// the language (11.26: a row per language with its flag, "Match my phone", In use on the one the
// app speaks). A pick goes through the foundation's setLanguage: the app redraws in it, and a change
// of direction (Arabic is right to left) reloads the JS, the worker going on. A call holds a pick
// back until it ends, as the desktop's language-switch.js does. Text size is the system's.
import { useEffect, useSyncExternalStore } from 'react'
import { Pressable, View } from 'react-native'
import { SvgXml } from 'react-native-svg'
import { useRoute } from '@react-navigation/native'
import { Avatar, Chip, Group, GroupHeader, Icon, Strip, Switch, T } from '../../ui'
import { useTheme } from '../../theme/theme'
import * as settings from '../../store/settings'
import { useMe } from '../../store/me'
import { LANGUAGES, lang, setLanguage, wanted, t } from '../../i18n'
import { state as call, signal as callSignal } from '../call/state/session'
import { set, usePref } from './prefs'
import { Note, Page } from './parts/Page'
import { CheckMark } from './parts/Check'
import { ABOUT, FLAGS, FLAG_LABELS } from './parts/flags'

const THEMES: [string, () => string, string | null][] = [
  ['dark', () => t('Dark'), 'moon'],
  ['light', () => t('Light'), 'sun'],
  ['system', () => t('System'), null]
]
const ACCENTS = () => [t('Lavender'), t('Mint'), t('Amber'), t('Sky'), t('Rose')]

// A pick made while a call is on waits for the call to end (the desktop's language-switch.js)
let pending: string | null = null
const pendingListeners = new Set<() => void>()
let offCall: (() => void) | null = null
function setPending(code: string | null) {
  pending = code
  for (const fn of pendingListeners) fn()
  // Listened to only while a pick waits (and never at import: the call's module may be loading)
  if (code && !offCall) {
    offCall = callSignal.subscribe(() => {
      if (!pending || call.roomId) return
      const next = pending
      setPending(null)
      setLanguage(next)
    })
  } else if (!code && offCall) {
    offCall()
    offCall = null
  }
}

function pick(code: string) {
  if (code === lang && !settings.get('languageAuto')) {
    setPending(null)
    return
  }
  if (call.roomId) {
    setPending(code)
    return
  }
  setLanguage(code)
}

export default function Appearance() {
  const theme = useTheme()
  const { me } = useMe()
  const themePick = String(
    useSyncExternalStore(settings.subscribe, () => settings.get('theme')) || 'system'
  )
  const accent = Number(usePref('accent')) || 0
  const auto = useSyncExternalStore(settings.subscribe, () => settings.get('languageAuto') === true)
  const waiting = useSyncExternalStore(
    (fn) => {
      pendingListeners.add(fn)
      return () => {
        pendingListeners.delete(fn)
      }
    },
    () => pending
  )
  const letter = me?.name || 'A'
  const accents = ACCENTS()
  // Dev builds only: capy://dev/settings.Appearance?devLang=ar&devTheme=light picks as a tap would,
  // so a simulator nobody can tap can be checked in every language and theme
  const route = useRoute<any>()
  const devLang = route.params?.devLang
  const devTheme = route.params?.devTheme
  useEffect(() => {
    if (!__DEV__) return
    if (devTheme === 'dark' || devTheme === 'light' || devTheme === 'system') {
      settings.set('theme', devTheme)
    }
    if (typeof devLang === 'string' && LANGUAGES.some((item) => item.code === devLang)) {
      pick(devLang)
    }
  }, [devLang, devTheme])

  return (
    <Page title={t('Appearance')}>
      <GroupHeader first>{t('Theme')}</GroupHeader>
      <View
        accessibilityRole='radiogroup'
        accessibilityLabel={t('Theme')}
        style={{
          flexDirection: 'row',
          marginHorizontal: 16,
          marginTop: 8,
          padding: theme.android ? 0 : 3,
          borderRadius: theme.android ? 999 : 10,
          backgroundColor: theme.android ? 'transparent' : theme.surface2,
          borderWidth: theme.android ? 1 : 0,
          borderColor: theme.borderStrong,
          overflow: 'hidden'
        }}
      >
        {THEMES.map(([value, label, icon]) => {
          const on = themePick === value
          return (
            <Pressable
              key={value}
              accessibilityRole='radio'
              accessibilityState={{ checked: on }}
              accessibilityLabel={label()}
              onPress={() => settings.set('theme', value)}
              style={{
                flex: 1,
                flexDirection: 'row',
                gap: 6,
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 40,
                borderRadius: theme.android ? 0 : 8,
                backgroundColor: on
                  ? theme.android
                    ? theme.surfaceSelected
                    : theme.surface
                  : 'transparent'
              }}
            >
              {icon ? <Icon name={icon} size={16} color={on ? theme.text : theme.text3} /> : null}
              <T size={14} weight={600} color={on ? theme.text : theme.text3}>
                {label()}
              </T>
            </Pressable>
          )
        })}
      </View>

      <GroupHeader>{t('Accent')}</GroupHeader>
      <View
        accessibilityRole='radiogroup'
        accessibilityLabel={t('Accent colour')}
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          marginTop: 10
        }}
      >
        {accents.map((name, index) => {
          const on = index === accent
          return (
            <Pressable
              key={index}
              accessibilityRole='radio'
              accessibilityState={{ checked: on }}
              accessibilityLabel={name}
              onPress={() => set('accent', index)}
              style={{
                padding: 3,
                borderRadius: 34,
                borderWidth: 2.5,
                borderColor: on ? theme.accent : 'transparent'
              }}
            >
              <Avatar name={letter} look={index} size={54} />
            </Pressable>
          )
        })}
      </View>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          marginTop: 20,
          marginHorizontal: 20,
          marginBottom: 2,
          gap: 8
        }}
      >
        <T
          size={12}
          weight={600}
          color={theme.text4}
          accessibilityRole='header'
          style={{ flex: 1, letterSpacing: 1.2, textTransform: 'uppercase' }}
        >
          {t('Language')}
        </T>
        <T size={13} weight={500} muted>
          {t('Match my phone')}
        </T>
        <Switch
          value={auto}
          label={t('Match my phone')}
          onValueChange={(on) => {
            if (call.roomId) return
            // Off: stay with the language the phone gave
            setLanguage(on ? wanted() : lang, { auto: on })
          }}
        />
      </View>
      <Group>
        {LANGUAGES.map((language) => {
          const inUse = language.code === lang
          const chosen = (waiting || lang) === language.code
          return (
            <Pressable
              key={language.code}
              accessibilityRole='radio'
              accessibilityState={{ checked: chosen }}
              accessibilityLabel={[language.name, t(ABOUT[language.code]), inUse ? t('In use') : '']
                .filter(Boolean)
                .join(', ')}
              onPress={() => pick(language.code)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 60,
                paddingVertical: theme.android ? 14 : 10,
                paddingHorizontal: theme.android ? 20 : 16,
                backgroundColor: pressed
                  ? theme.rowPressed
                  : theme.ios
                    ? theme.surface
                    : 'transparent'
              })}
            >
              <View
                accessible={!!FLAG_LABELS[language.code]}
                accessibilityLabel={FLAG_LABELS[language.code]}
                style={{ width: 34, height: 34, borderRadius: 17, overflow: 'hidden' }}
              >
                <SvgXml
                  xml={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${FLAGS[language.code]}</svg>`}
                  width={34}
                  height={34}
                />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <T weight={600} style={{ writingDirection: language.rtl ? 'rtl' : 'ltr' }}>
                    {language.name}
                  </T>
                  {language.code === 'en' ? <Chip label={t('Default')} mono small /> : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <T size={13} muted>
                    {t(ABOUT[language.code])}
                  </T>
                  {language.rtl ? <Chip label={t('RTL')} kind='accent' mono small /> : null}
                </View>
              </View>
              {inUse && !waiting ? (
                <Chip label={t('In use')} kind='ok' />
              ) : waiting === language.code ? (
                <Chip label={t('Pending')} kind='accent' />
              ) : (
                <CheckMark on={false} round />
              )}
            </Pressable>
          )
        })}
      </Group>
      {waiting ? (
        <Strip kind='accent' icon='phone' style={{ marginHorizontal: 16, marginTop: 10 }}>
          {t('Switches when your call ends.')}
        </Strip>
      ) : null}
      <Note style={{ marginTop: 10 }} size={12}>
        {t(
          'Menus, buttons and system messages. What people write stays as they wrote it. A new language reloads the screen; a call holds it back until it’s over.'
        )}
      </Note>

      <GroupHeader>{t('Text size')}</GroupHeader>
      <Note style={{ marginTop: 4 }}>
        {theme.ios
          ? t('Capy follows Dynamic Type from the system’s Settings.')
          : t('Capy follows the system’s font size and display size.')}
      </Note>
    </Page>
  )
}
