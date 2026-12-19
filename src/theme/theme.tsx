import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { Platform, useColorScheme } from 'react-native'
import * as settings from '../store/settings'
import { dark, light, withAccent, type Palette } from './tokens'

export type Theme = Palette & { isDark: boolean; ios: boolean; android: boolean }

const ThemeContext = createContext<Theme>({
  ...dark,
  isDark: true,
  ios: Platform.OS === 'ios',
  android: Platform.OS === 'android'
})

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme()
  const picked = useSyncExternalStore(settings.subscribe, () => settings.get('theme'))
  const accent = useSyncExternalStore(settings.subscribe, () => Number(settings.get('accent')) || 0)
  const isDark = picked === 'dark' || (picked !== 'light' && system !== 'light')
  const theme = useMemo<Theme>(
    () => ({
      ...withAccent(isDark ? dark : light, accent),
      isDark,
      ios: Platform.OS === 'ios',
      android: Platform.OS === 'android'
    }),
    [isDark, accent]
  )
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  return useContext(ThemeContext)
}
