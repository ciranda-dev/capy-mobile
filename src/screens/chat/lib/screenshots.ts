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
