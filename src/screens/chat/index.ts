/* global __DEV__ */
// The chat area's screens: B3 a room's chat (E2 a secure room's) and B5 a
// thread. The rooms list opens a room with navigate('chat.Chat', { roomId, messageId? }) (a
// messageId jumps to that message and lights it); a thread is 'chat.Thread' { roomId, id }; a new
// poll in the room (1.0.21) is 'chat.Poll' { roomId }.
import type { ComponentType } from 'react'
import type { ScreenDef } from '../../navigation/types'
import { ChatScreen } from './ChatScreen'
import { ThreadScreen } from './ThreadScreen'
import { PollScreen } from './PollScreen'
import { wire } from './lib/wire'
import { LinkAskHost } from './parts/LinkAsk'
import { DevHold } from './dev/DevHold'

// The chat's own listeners on the worker's pipe (sends on their way, files, clips), from the start
wire()

// A message swiped right replies (lib/swipe.ts): on iOS both go back only from the screen's edge,
// since iOS 26's back swipe from anywhere took that drag (navigation/options.ts)
export const screens: ScreenDef[] = [
  { name: 'chat.Chat', component: ChatScreen, backFromEdge: true },
  { name: 'chat.Thread', component: ThreadScreen, backFromEdge: true },
  { name: 'chat.Poll', component: PollScreen },
  // dev builds only: capy://dev/chat.DevHold?ready=1&cancel=0&run=1 (dev/DevHold.tsx)
  ...(__DEV__ ? [{ name: 'chat.DevHold', component: DevHold }] : [])
]

// "Open this link?" (16h), the one sheet every link of a message opens through
export const overlays: ComponentType[] = [LinkAskHost]
