import { StackActions } from '@react-navigation/native'
import { navigationRef } from './Navigator'
import type { Params } from './types'
import { isLeaving } from '../store/leaving'

export { navigationRef }
export type { ScreenDef, Params, TabName } from './types'

export function navigate(name: string, params?: Params) {
  if (isLeaving()) return
  const go = (tries = 0) => {
    if (isLeaving()) return
    if (!navigationRef.isReady()) {
      if (tries < 40) setTimeout(() => go(tries + 1), 250)
      return
    }
    const names: string[] = navigationRef.getRootState()?.routeNames || []
    // React Navigation 7's navigate pushes another Tabs instead of going back to it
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
