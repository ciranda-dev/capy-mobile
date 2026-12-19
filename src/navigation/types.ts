// What an area registers: each src/screens/<area>/index.ts exports `screens: ScreenDef[]`, and the
// navigator (src/navigation/Navigator.tsx) reads every area's list. An area never edits the
// navigator: it adds a ScreenDef to its own list. It may also export `overlays: ComponentType[]`,
// components mounted once over every screen once an identity is ready (the call's ring, the
// minimized call): each one positions itself (absolute) and lets touches through
// (pointerEvents 'box-none') where it draws nothing. And `banners: ComponentType[]`: strips in a
// column above the screens that push them down while they show (the call's "Back to call", C7);
// each returns null when it has nothing, and pads the status bar's height itself (the screens
// under a banner get a top inset of 0).
import type { ComponentType } from 'react'

export type TabName = 'rooms' | 'upcoming' | 'settings'

export type ScreenDef = {
  // Unique across the app, '<area>.<Screen>' (e.g. 'rooms.Join'). It is the route name for
  // navigation.navigate(name, params) and the dev deep link capy://dev/<name>?param=value
  name: string
  component: ComponentType<any>
  // 'onboarding': there while nobody is signed in (or a restore waits for another device);
  // 'app' (the default): there once an identity is ready
  gate?: 'onboarding' | 'app'
  // The root of a tab (Rooms, Upcoming, Settings): shown in the tab bar, not pushed
  tab?: TabName
  // How a pushed screen comes in: a push (default, swipe back on iOS), a sheet (iOS page sheet /
  // Android modal), or full screen (the call, the ring)
  presentation?: 'push' | 'sheet' | 'fullScreen' | 'transparent'
  // A push whose content takes sideways drags (the chat's swipe to reply): on iOS its back swipe
  // starts only at the screen's edge, never across the content as iOS 26's does (options.ts)
  backFromEdge?: boolean
  // The first screen of its gate (onboarding.Welcome); only one per gate
  initial?: boolean
}

// Params are plain JSON values, so a deep link can carry them: { roomId: '…' }
export type Params = Record<string, string | number | boolean | null | undefined> | undefined
