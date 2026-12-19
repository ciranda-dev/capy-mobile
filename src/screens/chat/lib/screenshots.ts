// A secure room's screenshots (spec E2): iOS can't keep one from being taken, it only says one was,
// so the phone tells the room ('secure-screenshot' { roomId }) and the room says it in red, a line
// among the messages: "Dana took a screenshot · 09:06". Nothing is kept: the lines live as long as
// the app does. Off while lib/release.ts SCREENSHOT_LINE is (the worker doesn't carry it yet)
import * as bus from '../../../worker/bus'
import { keyed } from './live'
import { SCREENSHOT_LINE } from './release'

export type Shot = { key: string; at: number }

export const shots = keyed<Shot[]>()

export function tookScreenshot(roomId: string) {
  if (SCREENSHOT_LINE) bus.send({ type: 'secure-screenshot', roomId })
}

let wired = false
export function wire() {
  if (wired || !SCREENSHOT_LINE) return
  wired = true
  bus.on((message) => {
    if (message.type !== 'secure-screenshot' || typeof message.roomId !== 'string') return
    if (typeof message.key !== 'string') return
    const at = Number.isFinite(message.at) ? message.at : Date.now()
    shots.update(message.roomId, (list = []) => [...list, { key: message.key, at }].slice(-50))
  })
}
