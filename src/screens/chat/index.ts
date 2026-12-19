/* global __DEV__ */
import type { ComponentType } from 'react'
import type { ScreenDef } from '../../navigation/types'
import { ChatScreen } from './ChatScreen'
import { ThreadScreen } from './ThreadScreen'
import { PollScreen } from './PollScreen'
import { wire } from './lib/wire'
import { LinkAskHost } from './parts/LinkAsk'
import { DevHold } from './dev/DevHold'

wire()

export const screens: ScreenDef[] = [
  { name: 'chat.Chat', component: ChatScreen, backFromEdge: true },
  { name: 'chat.Thread', component: ThreadScreen, backFromEdge: true },
  { name: 'chat.Poll', component: PollScreen },
  ...(__DEV__ ? [{ name: 'chat.DevHold', component: DevHold }] : [])
]

export const overlays: ComponentType[] = [LinkAskHost]
