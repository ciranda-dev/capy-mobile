/* global __DEV__ */
// The app's navigation (spec §3): before an identity, the onboarding screens; once one is ready, a
// stack whose first screen holds the three tabs (Rooms, Upcoming, Settings) and every other screen
// is pushed over them (a push with swipe back on iOS, the system back on Android; sheets and
// full-screen screens as each ScreenDef says). Every area's screens come from its
// src/screens/<area>/index.ts; nothing area-specific lives here.
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { Linking, Pressable, View } from 'react-native'
import {
  NavigationContainer,
  createNavigationContainerRef,
  DarkTheme,
  DefaultTheme,
  StackActions
} from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs'
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context'
import { File, Paths } from 'expo-file-system'
import type { ScreenDef, TabName } from './types'
import { screenOptions } from './options'
import { useTheme } from '../theme/theme'
import { getMe, useMe } from '../store/me'
import * as reminders from '../store/reminders'
import * as bus from '../worker/bus'
import * as roomStore from '../store/rooms'
import * as settingsStore from '../store/settings'
import { useHeld } from './hold'
import { openedBefore, rememberOpened } from './opened'
import { noteGate, takePlace } from './place'
import { devPress, devPresses } from '../dev/press'
import * as frames from '../lib/frames'
import { Icon, T, Screen, TopBar, LargeTitle } from '../ui'
import { setLanguage, t } from '../i18n'
import * as onboarding from '../screens/onboarding'
import * as rooms from '../screens/rooms'
import * as chat from '../screens/chat'
import { saveDraft } from '../screens/chat/lib/sends'
import { openLink } from '../screens/chat/parts/LinkAsk'
import * as call from '../screens/call'
import * as meetings from '../screens/meetings'
import * as settings from '../screens/settings'

type Area = { screens: ScreenDef[]; overlays?: ComponentType[]; banners?: ComponentType[] }
const AREAS: Area[] = [onboarding, rooms, chat, call, meetings, settings]

export const ALL: ScreenDef[] = AREAS.flatMap((area) => area.screens)
// Mounted once over every screen of the app (the ring, the minimized call): each area's `overlays`
const OVERLAYS: ComponentType[] = AREAS.flatMap((area) => area.overlays ?? [])
// Strips that push every screen down while they show (the call's "Back to call", C7): each area's
// `banners`, in a column above the screens
const BANNERS: ComponentType[] = AREAS.flatMap((area) => area.banners ?? [])

export const navigationRef = createNavigationContainerRef<any>()

const Stack = createNativeStackNavigator()
const Tabs = createBottomTabNavigator()

const TABS: { name: TabName; label: string; icon: string }[] = [
  { name: 'rooms', label: 'Rooms', icon: 'rooms' },
  { name: 'upcoming', label: 'Upcoming', icon: 'cal' },
  { name: 'settings', label: 'Settings', icon: 'gear' }
]

export function Navigator() {
  const theme = useTheme()
  const { state, me } = useMe()
  const held = useHeld()
  // The app once an identity is ready and has a name here, and no last card of the first run holds
  // it (hold.ts); before that the onboarding, in the phase the worker says: words to make or type
  // ('none'), another device of yours to wait for ('pairing', A6), a device link that waits
  // ('linking', 1.0.12: M1·e), or a name to give an identity a restore brought with none ('naming')
  // A linked device's account says 'linking' at every start until it has opened again: one that
  // opened here before goes to its rooms meanwhile, never back to the link's last card (opened.ts)
  const opening = state === 'linking' && !!me && openedBefore(me.key)
  const gate = (state === 'ready' || opening) && me?.name && !held ? 'app' : 'onboarding'
  useEffect(() => {
    if (state === 'ready') rememberOpened(me?.key)
  }, [state, me?.key])
  const phase =
    state === 'pairing'
      ? 'pairing'
      : state === 'linking'
        ? 'linking'
        : state === 'ready'
          ? 'naming'
          : 'none'
  const navTheme = useMemo(
    () => ({
      ...(theme.isDark ? DarkTheme : DefaultTheme),
      colors: {
        ...(theme.isDark ? DarkTheme : DefaultTheme).colors,
        background: theme.bg,
        card: theme.bg,
        text: theme.text,
        border: theme.border,
        primary: theme.accent
      }
    }),
    [theme]
  )
  useDevLinks()
  // The place the person was on when the language changed, given to the container once (place.ts)
  const initial = useRef<object | null | undefined>(undefined)
  if (state === 'boot') return <View style={{ flex: 1, backgroundColor: theme.bg }} />
  noteGate(gate)
  if (initial.current === undefined) initial.current = takePlace(gate) ?? null
  const list = ALL.filter((screen) => (screen.gate ?? 'app') === gate && !screen.tab)
  const has = (name: string) => list.some((screen) => screen.name === name)
  const first =
    gate === 'app'
      ? 'Tabs'
      : phase === 'pairing' && has('onboarding.Devices')
        ? 'onboarding.Devices'
        : phase === 'linking' && has('onboarding.LinkWait')
          ? 'onboarding.LinkWait'
          : phase === 'naming' && has('onboarding.Name')
            ? 'onboarding.Name'
            : list.find((screen) => screen.initial)?.name
  return (
    <NavigationContainer
      ref={navigationRef}
      theme={navTheme}
      initialState={(initial.current as any) ?? undefined}
    >
      <WithBanners on={gate === 'app'}>
        <Stack.Navigator
          key={gate}
          initialRouteName={first}
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.bg },
            animation: theme.android ? 'fade_from_bottom' : 'default',
            // a screen under another (Rooms under a chat, a chat under its call) draws nothing while
            // it's covered: each message redrew the whole list under the chat (0.0.3 item 12)
            freezeOnBlur: true
          }}
        >
          {gate === 'app' ? <Stack.Screen name='Tabs' component={TabRoots} /> : null}
          {list.map((screen) => (
            <Stack.Screen
              key={screen.name}
              name={screen.name}
              component={screen.component}
              options={screenOptions(screen)}
            />
          ))}
          {gate === 'onboarding' && list.length === 0 ? (
            <Stack.Screen name='onboarding.none' component={Nothing} />
          ) : null}
        </Stack.Navigator>
      </WithBanners>
      {gate === 'app' ? OVERLAYS.map((Overlay, i) => <Overlay key={i} />) : null}
    </NavigationContainer>
  )
}

// The banners' column over the screens. A banner that has something to say draws it (and pads the
// status bar's height itself, painting that strip); one that hasn't returns null. While the column
// has any height, the screens under it get a top inset of 0, so they start right under the banner
function WithBanners({ on, children }: { on: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets()
  const [height, setHeight] = useState(0)
  const shown = on && BANNERS.length > 0 && height > 0
  const value = useMemo(() => (shown ? { ...insets, top: 0 } : insets), [shown, insets])
  return (
    <View style={{ flex: 1 }}>
      {on && BANNERS.length > 0 ? (
        <View onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
          {BANNERS.map((Banner, i) => (
            <Banner key={i} />
          ))}
        </View>
      ) : null}
      <SafeAreaInsetsContext.Provider value={value}>
        <View style={{ flex: 1 }}>{children}</View>
      </SafeAreaInsetsContext.Provider>
    </View>
  )
}

function TabRoots() {
  const roots = new Map(ALL.filter((s) => s.tab).map((s) => [s.tab, s]))
  return (
    <Tabs.Navigator
      screenOptions={{ headerShown: false, freezeOnBlur: true }}
      tabBar={(props) => <TabBar {...props} />}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          component={roots.get(tab.name)?.component ?? placeholderFor(tab.label)}
        />
      ))}
    </Tabs.Navigator>
  )
}

// A tab whose area hasn't registered its root yet: its title, nothing made up under it
const placeholders = new Map<string, () => React.JSX.Element>()
function placeholderFor(label: string) {
  if (!placeholders.has(label)) {
    placeholders.set(label, function TabPlaceholder() {
      const theme = useTheme()
      return (
        <Screen>
          {theme.android ? <TopBar title={t(label)} /> : <View style={{ height: 52 }} />}
          <LargeTitle>{t(label)}</LargeTitle>
        </Screen>
      )
    })
  }
  return placeholders.get(label)!
}

function Nothing() {
  return <Screen>{null}</Screen>
}

// mobile.css .tabs: iOS, a tab bar (border on top, the sidebar's colour, 10/600 labels, accent
// when on); Android, a Material 3 navigation bar (the panel's colour, a pill behind the icon that
// is on, 12 labels)
function TabBar({ state, navigation }: BottomTabBarProps) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View
      accessibilityRole='tablist'
      style={{
        flexDirection: 'row',
        justifyContent: 'space-around',
        paddingTop: theme.android ? 10 : 8,
        paddingHorizontal: theme.android ? 8 : 10,
        paddingBottom: Math.max(insets.bottom, theme.android ? 6 : 0),
        borderTopWidth: theme.ios ? 1 : 0,
        borderColor: theme.border,
        backgroundColor: theme.android ? theme.panel : theme.sidebar
      }}
    >
      {state.routes.map((route, index) => {
        const tab = TABS.find((item) => item.name === route.name)!
        const on = state.index === index
        const color = on ? (theme.android ? theme.text : theme.accent) : theme.text4
        return (
          <Pressable
            key={route.key}
            accessibilityRole='tab'
            accessibilityState={{ selected: on }}
            accessibilityLabel={t(tab.label)}
            onPress={() => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true
              })
              if (!on && !event.defaultPrevented) navigation.navigate(route.name)
            }}
            style={{
              flex: 1,
              alignItems: 'center',
              gap: theme.android ? 4 : 3,
              paddingVertical: 2
            }}
          >
            <View
              style={
                theme.android
                  ? {
                      width: 64,
                      height: 32,
                      borderRadius: 16,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: on ? theme.surfaceSelected : 'transparent'
                    }
                  : undefined
              }
            >
              <Icon name={tab.icon} color={on && theme.android ? theme.text : color} />
            </View>
            <T size={theme.android ? 12 : 10} weight={600} color={color} lineHeight={14}>
              {t(tab.label)}
            </T>
          </Pressable>
        )
      })}
    </View>
  )
}

let initialLinkRead = false

// Dev deep links: capy://dev/<screen name>?param=value opens any registered screen with those
// params (xcrun simctl openurl booted 'capy://dev/rooms.Join?invite=…', or
// adb shell am start -W -a android.intent.action.VIEW -d 'capy://dev/…'). capy://dev/tab/<tab>
// opens a tab. Only in dev builds; a screen of the other gate (an app screen before an identity)
// is refused with a line in Metro's log
function useDevLinks() {
  useEffect(() => {
    if (!__DEV__) return
    const open = (url: string | null) => {
      if (!url) return
      const match = /^capy:\/\/dev\/([^?#]+)(?:\?([^#]*))?/.exec(url)
      if (!match) return
      const path = decodeURIComponent(match[1])
      const params: Record<string, string> = {}
      for (const pair of (match[2] || '').split('&')) {
        if (!pair) continue
        const [key, value = ''] = pair.split('=')
        params[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, ' '))
      }
      // capy://dev/identity?name=Ana&look=2: an identity made as onboarding makes one (fresh words
      // from the worker, then create-identity), skipping its screens; the words are never logged
      if (path === 'identity') {
        devIdentity(params.name || 'Dev', Number(params.look) || 0)
        return
      }
      if (path === 'nudge') {
        devNudge(params)
        return
      }
      // capy://dev/dump: who is signed in, the rooms and the screen on top, as JSON in the app's
      // Documents/capy-dev-state.json (iOS: simctl get_app_container; Android: run-as … cat files/…)
      if (path === 'dump') {
        devDump()
        return
      }
      // capy://dev/set?language=en|pt-BR|es|ar&theme=dark|light|system&accent=0-4: as Settings →
      // Appearance sets them (the theme and the accent first; a language that turns the layout's
      // direction reloads the app, as the Appearance page does)
      if (path === 'set' || path === 'language') {
        if (params.theme && ['dark', 'light', 'system'].includes(params.theme)) {
          settingsStore.set('theme', params.theme)
        }
        if (params.accent !== undefined && /^[0-4]$/.test(params.accent)) {
          settingsStore.set('accent', Number(params.accent))
        }
        // aiAllowance=<bytes>&aiFree=<bytes> (0 clears them): Notes & AI's verdicts as a smaller
        // phone would see them (src/ai/device.ts), for a simulator iOS sets no allowance on
        for (const key of ['aiAllowance', 'aiFree']) {
          if (params[key] !== undefined && /^\d+$/.test(params[key])) {
            settingsStore.set(key, Number(params[key]) || null)
          }
        }
        const code = params.language || params.code
        if (code) setLanguage(code)
        return
      }
      // capy://dev/link-ask?href=…: a message's link pressed ("Open this link?", 16h)
      if (path === 'link-ask') {
        openLink(String(params.href || ''))
        return
      }
      // capy://dev/draft?roomId=…&text=…&times=N: a draft in the room's composer (the text N
      // times, so a check can reach a field's limit), then the room opens with it
      if (path === 'draft') {
        const times = Math.min(10000, Math.max(1, Number(params.times) || 1))
        saveDraft(params.roomId || '', String(params.text || '').repeat(times))
        if (navigationRef.isReady()) navigationRef.navigate('chat.Chat', { roomId: params.roomId })
        return
      }
      // capy://dev/send?json=<urlencoded JSON>: one message to the worker, as a screen sends it.
      // Never what touches the words or the identity's life (ipc.js's identity and devices types)
      if (path === 'send') {
        let message: any = null
        try {
          message = JSON.parse(params.json || '')
        } catch {}
        if (!message || typeof message.type !== 'string') {
          console.warn('dev send: json must be a message with a type')
        } else if (DEV_SEND_REFUSED.has(message.type)) {
          console.warn(`dev send: ${message.type} is refused (words, identity, devices)`)
        } else {
          bus.send(message)
        }
        return
      }
      // capy://dev/press?label=Accept&nth=0: presses the control VoiceOver calls that (the last
      // mounted, or the nth from the last), as a tap would (src/dev/press.ts). capy://dev/keys?
      // digits=123456: Capy's keypad, a key at a time, as fingers would
      if (path === 'press') {
        devPress(params.label || '', Number(params.nth) || 0)
        return
      }
      // capy://dev/frames?name=arrive&ms=3000: how smooth the JavaScript thread keeps the next
      // `ms` (src/lib/frames.ts), one [frames] line in Metro's log
      if (path === 'frames') {
        frames.start(params.name || 'frames', Number(params.ms) || 2000)
        return
      }
      // capy://dev/presses?labels=Attach|Cancel&times=20&every=120: those presses in turn, at a
      // finger's pace no script's taps reach (src/dev/press.ts devPresses)
      if (path === 'presses') {
        const labels = (params.labels || '').split('|').filter(Boolean)
        devPresses(labels, Number(params.times) || 1, Number(params.every) || 150).then((landed) =>
          console.log(`dev presses: ${landed} landed`)
        )
        return
      }
      if (path === 'keys') {
        const digits = (params.digits || '').replace(/[^0-9]/g, '').split('')
        const next = () => {
          const digit = digits.shift()
          if (digit === undefined) return
          devPress('Keypad ' + digit)
          setTimeout(next, 250)
        }
        next()
        return
      }
      const go = () => {
        if (!navigationRef.isReady()) return setTimeout(go, 300)
        if (path.startsWith('tab/')) {
          // back to the tabs, as a person's Back does (navigate would push another Tabs)
          navigationRef.dispatch(StackActions.popTo('Tabs', { screen: path.slice(4) }))
          return
        }
        const names = navigationRef.getRootState()?.routeNames || []
        if (!names.includes(path)) {
          console.warn(`dev link: ${path} isn't a screen here (registered: ${names.join(', ')})`)
          return
        }
        navigationRef.navigate(path, params)
      }
      go()
    }
    // The link Capy was opened with, once per JavaScript load: the navigator mounts again for a new
    // language (App.tsx), and Android's launch intent would run its dev link again each time
    if (!initialLinkRead) {
      initialLinkRead = true
      Linking.getInitialURL().then(open)
    }
    const sub = Linking.addEventListener('url', ({ url }) => open(url))
    // iOS asks "Open in “Capy”?" for a link `simctl openurl` opens, and nobody can tap it on a
    // simulator: scripts/dev-link.sh writes the link into a file in the app's Documents instead
    // (xcrun simctl get_app_container), which a dev build reads, runs and deletes, once a second
    // (the File is made once: making it, Paths.document's directory and its URL, held the JavaScript
    // thread a while every second and showed in every dev measure of the screens)
    let file: File | null = null
    const poll = setInterval(() => {
      try {
        file ??= new File(Paths.document, 'capy-dev-link.txt')
        if (!file.exists) return
        const url = file.textSync().trim()
        file.delete()
        open(url)
      } catch {}
    }, 1000)
    return () => {
      sub.remove()
      clearInterval(poll)
    }
  }, [])
}

// What capy://dev/send never sends: the words, making, restoring or leaving an identity, and this
// identity's devices (workers/lib/ipc.js's names for them)
const DEV_SEND_REFUSED = new Set([
  // 1.0.12: a device link, a device's answer, the words file, the words forgotten, a PIN's reset
  'link-device',
  'stop-linking',
  'retry-link',
  'device-link-start',
  'device-link-answer',
  'device-link-cancel',
  'get-device-link',
  'restore-from-file',
  'forget-words-here',
  'open-words', // 0.0.3: the sealed words read again
  'pin-reset-ask',
  'pin-reset-words',
  'pin-reset-approve',
  'pin-reset',
  'seal',
  'new-words',
  'wordlist',
  'get-words',
  'create-identity',
  'restore-identity',
  'start-fresh',
  'use-link-code',
  'link-code',
  'get-devices',
  'remove-device',
  'remove-unopened-devices',
  'logout',
  'feedback-key',
  'blind-peers',
  'blind-relays',
  'sealed',
  'call-limit',
  'pear:applyUpdate'
])

// capy://dev/dump's file: never the words or a key's secret, only what tests need to address things
function devDump() {
  try {
    const me = getMe()
    const state = {
      at: new Date().toISOString(),
      me: me ? { key: me.key, name: me.name } : null,
      rooms: roomStore.listedRooms().map((room) => ({
        id: room.id,
        name: room.name,
        secure: room.secure !== null,
        members: room.members.size,
        // who this phone counts online, by role only (me, or another member): no keys, no names
        online: [...room.members.values()]
          .filter((member) => member.online)
          .map((member) => (member.me ? 'me' : 'other')),
        messages: room.history.length
      })),
      // the route's name only: its params can hold what a dev link put in a field
      route: navigationRef.isReady()
        ? { name: navigationRef.getCurrentRoute()?.name ?? null }
        : null
    }
    new File(Paths.document, 'capy-dev-state.json').write(JSON.stringify(state, null, 2) + '\n')
  } catch (err) {
    console.warn('dev dump:', err instanceof Error ? err.message : String(err))
  }
}

// The dev link's identity: as the first run does it (new-words, then create-identity with a name
// and a look); the navigator goes to the app once the worker says the identity is ready
async function devIdentity(name: string, look: number) {
  try {
    if (getMe()) {
      console.warn('dev identity: this phone has one already')
      return
    }
    await bus.request({ type: 'new-words' }, 'new-words')
    const reply = await bus.request(
      { type: 'create-identity', name, look: Math.min(4, Math.max(0, look)) },
      (m) => m.type === 'identity' && m.state === 'ready'
    )
    reminders.start(reply.me?.key, 'new') // the words card with its first room, as the first run
  } catch (err) {
    console.warn('dev identity:', err instanceof Error ? err.message : String(err))
  }
}

// capy://dev/nudge?words=new|done|none&days=4&shown=1: where this identity stands on the path after
// the first run (src/store/reminders.ts), for a check of the room list's card: the path started
// `days` ago with the words new, done or absent (a linked phone), and shown marks the words as
// shown in Settings. Nothing of the words themselves is touched
function devNudge(params: Record<string, string>) {
  const me = getMe()
  if (!me) return
  const words = params.words === 'done' ? 'done' : params.words === 'none' ? null : 'new'
  reminders.forget(me.key)
  reminders.start(me.key, words, Date.now() - (Number(params.days) || 0) * 24 * 60 * 60 * 1000)
  if (params.shown === '1') reminders.markShown(me.key)
}
