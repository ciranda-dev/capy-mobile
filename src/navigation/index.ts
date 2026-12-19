// Navigation from anywhere, also outside a component (a notification's tap, a worker event, a
// deep link): navigate('chat.Chat', { roomId }). Waits until the navigator is up; a name the
// current gate doesn't have (an app screen before an identity) is dropped with a warning, and
// nothing goes anywhere while a log out is under way.
import { StackActions } from '@react-navigation/native'
import { navigationRef } from './Navigator'
import type { Params } from './types'
import { isLeaving } from '../store/leaving'

export { navigationRef }
export type { ScreenDef, Params, TabName } from './types'

export function navigate(name: string, params?: Params) {
  // A log out under way goes nowhere but the first screen, which the navigator shows by itself
  // once nobody is signed in (store/leaving.ts: a notification's tap or a link opens nothing)
  if (isLeaving()) return
  const go = (tries = 0) => {
    if (isLeaving()) return
    if (!navigationRef.isReady()) {
      if (tries < 40) setTimeout(() => go(tries + 1), 250)
      return
    }
    const names: string[] = navigationRef.getRootState()?.routeNames || []
    // A tab is the stack's first screen: back to it, closing what was pushed over it (React
    // Navigation 7's navigate pushes another Tabs instead, and the screens under it stay open)
    if (name.startsWith('tab/')) {
      if (!names.includes('Tabs')) return
      navigationRef.dispatch(StackActions.popTo('Tabs', { screen: name.slice(4) }))
      return
    }
    if (!names.includes(name)) {
      console.warn(`navigate: ${name} isn't a screen here`)
      return
    }
    navigationRef.navigate(name, params)
  }
  go()
}

export function goBack() {
  if (navigationRef.isReady() && navigationRef.canGoBack()) navigationRef.goBack()
}
