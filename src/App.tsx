import { useEffect, useState } from 'react'
import { StatusBar } from 'expo-status-bar'
import * as SplashScreen from 'expo-splash-screen'
import { useFonts } from 'expo-font'
import {
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
  Figtree_800ExtraBold
} from '@expo-google-fonts/figtree'
import {
  JetBrainsMono_500Medium,
  JetBrainsMono_600SemiBold
} from '@expo-google-fonts/jetbrains-mono'
import {
  NotoSansArabic_400Regular,
  NotoSansArabic_700Bold
} from '@expo-google-fonts/noto-sans-arabic'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ReadAloudBar } from './ui/ReadAloudBar'
import * as bus from './worker/bus'
import './worker/busy'
import * as me from './store/me'
import * as rooms from './store/roomsWire'
import * as sync from './store/sync'
import * as badge from './store/badge'
import * as settings from './store/settings'
import { ThemeProvider, useTheme } from './theme/theme'
import { Navigator, navigationRef } from './navigation/Navigator'
import { keepPlace, savePlace } from './navigation/place'
import { ConfirmHost } from './ui/ConfirmHost'
import { initNotifications } from './notifications'
import * as push from './push'
import { applyDirection, onLanguageReload } from './i18n'
import { bootSettings } from './screens/settings/boot'
import { initPin } from './lock/pin'
import { initLock, useLock } from './lock/state'
import { LockScreen } from './lock/LockScreen'
import { LeavingCover } from './ui/LeavingCover'
import { OpenedLink } from './screens/onboarding/OpenedLink'
import { WordsPrompt } from './screens/settings/WordsPrompt'
import { confirmBoot } from './lib/ota'

SplashScreen.preventAutoHideAsync().catch(() => {})

me.init()
rooms.init()
sync.init()
badge.init()
initPin()
initLock()
const offFirst = bus.on(() => {
  offFirst()
  bootSettings()
})
bus.start()
initNotifications()
push.init()
applyDirection()
onLanguageReload(() => savePlace(navigationRef.isReady() ? navigationRef.getRootState() : null))

export default function App() {
  const [fontsLoaded] = useFonts({
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
    Figtree_800ExtraBold,
    JetBrainsMono_500Medium,
    JetBrainsMono_600SemiBold,
    NotoSansArabic_400Regular,
    NotoSansArabic_700Bold
  })
  const identity = me.useMe()
  const lock = useLock()
  const languageKey = () => `${settings.get('language')}|${settings.get('languageAuto')}`
  const [language, setLanguage] = useState(languageKey)
  useEffect(() => {
    let now = languageKey()
    return settings.subscribe(() => {
      const next = languageKey()
      if (next === now) return
      now = next
      if (navigationRef.isReady()) keepPlace(navigationRef.getRootState())
      setLanguage(next)
    })
  }, [])
  const ready = fontsLoaded && (identity.state !== 'boot' || identity.failed !== null) && lock.known
  useEffect(() => {
    if (!ready) return
    SplashScreen.hideAsync().catch(() => {})
    confirmBoot()
  }, [ready])
  if (!fontsLoaded) return null
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Bar />
        <Navigator key={language} />
        <ReadAloudBar />
        <OpenedLink />
        <WordsPrompt />
        <ConfirmHost />
        <LeavingCover />
        <LockScreen />
      </ThemeProvider>
    </SafeAreaProvider>
  )
}

function Bar() {
  const theme = useTheme()
  return <StatusBar style={theme.isDark ? 'light' : 'dark'} />
}
