// Capy on a phone. As the template's App.tsx: start the Bare worklet once and talk to it over the
// one pipe (src/worker/bus.ts); the rest is Capy's view: the fonts, the theme, who is signed in
// (src/store/me.ts) and the navigator, which shows onboarding or the app (src/navigation).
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
import * as bus from './worker/bus'
import './worker/busy' // what keeps Capy going a while after it leaves the screen (linger.ts)
import * as me from './store/me'
import * as rooms from './store/rooms'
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
import { confirmBoot } from './lib/ota'

SplashScreen.preventAutoHideAsync().catch(() => {})

// Once per JS load: everything that listens to the worker, then the worker (its boot's 'identity',
// 'rooms' and 'messages' must find their listeners in place)
me.init()
rooms.init()
sync.init()
badge.init() // the unread count on the home-screen icon (0.0.4, item 20)
// The lock's: the worker's seal requests and its word that the PIN may go come from its boot on,
// and Capy opens locked when a lock is on (src/lock)
initPin()
initLock()
// The settings the worker keeps per device (the privacy switches), sent once the worker is
// up, as the desktop's app.js does on its first message (settings' boot.ts)
const offFirst = bus.on(() => {
  offFirst()
  bootSettings()
})
bus.start()
initNotifications()
push.init() // notifications while Capy is closed (iOS) or Stay connected (Android), 0.0.4 item 17
applyDirection()
// A language that turns the layout's direction reloads the JavaScript: the screen the person was
// on is saved first, and the next start opens there (navigation/place.ts)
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
  // A new language redraws the app in it, where the person was: the screens open and the pages'
  // scroll are kept for the navigator that mounts in it (navigation/place.ts)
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
  // The splash stays until the fonts are in, the worker said who uses this phone (or failed) and
  // the lock knows whether it is on: nothing of the rooms shows before the lock covers them. That is
  // also when this bundle has started, for the boot guard (src/lib/ota.ts)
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
        {/* a new language redraws everything in it (src/i18n.ts) */}
        <Navigator key={language} />
        <OpenedLink />
        {/* every confirm's sheet (src/ui/confirm.ts), under the lock */}
        <ConfirmHost />
        {/* a log out under way holds everything under it until the worker answers (store/leaving) */}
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
