import * as bus from '../../../worker/bus'
import { getMe } from '../../../store/me'
import { createSignal } from './store'
import { createInk, createPen } from '../lib/inkModel'
import type { InCall, MineInCall } from './calls'

export const signal = createSignal('ink')

const ink = createInk()
let roomId: string | null = null
let callId: string | null = null

const pen = createPen(
  (message) => {
    if (roomId) bus.send({ type: 'screen-ink', roomId, ink: message })
  },
  (message) => {
    const me = getMe()?.key
    if (me && ink.apply(me, message, performance.now())) signal.changed()
  }
)

export const { laser, start, move, end, clear } = pen

export function leave() {
  pen.end()
  pen.stop()
  ink.show(new Set())
  roomId = null
  callId = null
}

export function follow(room: string, call: string | null, list: InCall[], mine: MineInCall[]) {
  if (room !== roomId || (call && callId && call !== callId)) {
    leave()
    signal.changed()
    roomId = room
    callId = call
  } else if (call && !callId) {
    callId = call
  }
  const screens = new Set(list.filter((person) => person.screen && !person.me).map((p) => p.key))
  const me = getMe()?.key
  if (me && mine.some((device) => device.screen)) screens.add(me)
  if (ink.show(screens)) signal.changed()
}

export function take({ from, ink: message }: bus.Message) {
  if (typeof from === 'string' && ink.apply(from, message, performance.now())) signal.changed()
}

export function drawnOn(screen: string) {
  return ink.drawn(screen, performance.now())
}
