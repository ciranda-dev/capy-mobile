import { Platform } from 'react-native'
import { native } from './native'

export type CallKitDoes = {
  ringing(): void
  answer(roomId: string): void
  end(roomId: string): void
  mute(muted: boolean): void
}

let room: string | null = null
let muted: boolean | null = null
let rung: string | null = null
let systemMuted: boolean | null = null

const there = () => Platform.OS === 'ios' && !!native?.callStart

// the system's own call: the iPhone's Recents, the lock screen, a cellular call that comes in
export function reportCall(roomId: string, name: string, video: boolean, incoming: boolean) {
  if (!there()) return
  room = roomId
  muted = null
  rung = null
  native!.callStart!(roomId, name, video, incoming)
}

export function reportMuted(next: boolean) {
  if (!there() || room === null || next === muted) return
  muted = next
  native!.callMuted!(next)
}

export function reportEnded() {
  if (!there()) return
  room = null
  muted = null
  native!.callEnd!()
}

// muted on the lock screen before Capy could join the call it answered there
export function takeSystemMute() {
  const was = systemMuted
  systemMuted = null
  return was
}

// rung by a VoIP push: Capy's own ring stays quiet, the system's rings
export const systemRings = (roomId: string) => rung === roomId

export function endSystemRing(roomId: string) {
  if (!there() || rung !== roomId) return
  rung = null
  native!.endRing!(roomId)
}

export function followCallKit(does: CallKitDoes): () => void {
  if (!there()) return () => {}
  const take = () =>
    native!.takeCallAnswer!()
      .then((answered) => {
        if (typeof answered?.room !== 'string' || !answered.room) return
        if (answered.muted === true) systemMuted = true
        does.answer(answered.room)
      })
      .catch((err) => console.warn('callkit: answer', err?.message))
  const subscription = native!.addListener('onCallKit', (event: any) => {
    if (event?.action === 'ringing' && typeof event.room === 'string') {
      rung = event.room
      systemMuted = null
      return does.ringing()
    }
    if (event?.action === 'answer') {
      rung = null
      return void take()
    }
    if (event?.action === 'end' && typeof event.room === 'string') {
      if (event.room === rung) rung = null
      if (event.room === room) {
        room = null
        muted = null
      }
      return does.end(event.room)
    }
    if (event?.action !== 'mute') return
    if (room === null) {
      systemMuted = event.muted === true
      return
    }
    muted = event.muted === true
    does.mute(muted)
  })
  void take()
  native!.rungCall!()
    .then((roomId) => {
      if (typeof roomId !== 'string' || !roomId) return
      rung = roomId
      does.ringing()
    })
    .catch(() => {})
  return () => subscription.remove()
}
