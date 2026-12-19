import type { ComponentType } from 'react'

export type TabName = 'rooms' | 'upcoming' | 'settings'

export type ScreenDef = {
  name: string
  component: ComponentType<any>
  gate?: 'onboarding' | 'app'
  tab?: TabName
  presentation?: 'push' | 'sheet' | 'fullScreen' | 'transparent'
  backFromEdge?: boolean
  initial?: boolean
}

export type Params = Record<string, string | number | boolean | null | undefined> | undefined
