// When a call rings, the desktop's renderer/js/views/call/ring.js as rules with no clock, sound or
// screen of their own (state/ring.ts runs them; test/ring.test.ts checks them). Only a call that
// just started rings, once, and not with Do not disturb on or the room muted; the room keeps
// showing the call and its Join after that. A call you were in never rings again, and it only
// counts as over once it has been empty for EMPTY_FOR, so a connection that drops for a moment
// doesn't make it ring. 15.16: a call another device of yours is in is yours: it never rings here.
// The same card comes up once, quietly (no sound, no vibration, no notification), saying your call
// is on another device, with Join; and a ring that you answer on another device turns into it.
export const RING_FOR = 30000 // ms a ring lasts at most
export const FRESH = 60000 // ms: a call older than this when you first see it doesn't ring
export const EMPTY_FOR = 3000 // ms a call stays empty before the next one in the room is a new call

export type RingPerson = { key: string; ms: number; me?: boolean }

// quiet: the card of 15.16, which rings nothing. id: a new one for every ring or card that starts
// (an update of who is in it keeps it), so whoever plays its sound knows when to start and stop
export type Ringing<P extends RingPerson = RingPerson> = {
  id: number
  roomId: string
  others: P[]
  quiet: boolean
  since: number
}

export type RingEnv = {
  now(): number
  // Capy's Do not disturb (not while Busy, which rings silently) or the room muted
  quieted(roomId: string): boolean
}

export function createRingRules<P extends RingPerson = RingPerson>(env: RingEnv) {
  let ringing: Ringing<P> | null = null
  let count = 0
  const seen = new Map<string, { emptySince: number | null }>() // the call that rang, or you were in

  const begin = (roomId: string, others: P[], quiet: boolean) => {
    ringing = { id: ++count, roomId, others, quiet, since: env.now() }
  }
  const stop = () => {
    const was = ringing !== null
    ringing = null
    return was
  }

  return {
    current: () => ringing,

    // Each change in a room's call. here: you're in that call on this phone; mine: how many of
    // your other devices are in it (15.16), which are you
    changed(roomId: string, people: P[], { here, mine = 0 }: { here: boolean; mine?: number }) {
      const now = env.now()
      const others = people.filter((person) => !person.me)
      const elsewhere = !here && mine > 0
      const known = seen.get(roomId)
      if (people.length === 0 && !here && !elsewhere) {
        if (known && known.emptySince === null) known.emptySince = now
      } else if (known && known.emptySince !== null && now - known.emptySince >= EMPTY_FOR) {
        seen.delete(roomId) // that call ended a while ago: this is a new one
      } else if (known) {
        known.emptySince = null // back before it counted as over: the same call
      }
      // it rang here and you answered on another device of yours: the card says where it went
      const answered = elsewhere && ringing?.roomId === roomId && !ringing.quiet
      if (ringing?.roomId === roomId) {
        if (ringing.quiet) {
          if (elsewhere) ringing = { ...ringing, others }
          else stop()
        } else if (others.length === 0 || here || elsewhere) stop()
        else ringing = { ...ringing, others }
      }
      // You're in it, here or on another device of yours: it never rings for you
      if (here || elsewhere) {
        const first = !seen.has(roomId)
        seen.set(roomId, { emptySince: null })
        const show = (first && !env.quieted(roomId)) || answered
        if (elsewhere && show && !ringing) begin(roomId, others, true)
        return
      }
      if ((ringing && !ringing.quiet) || others.length === 0 || seen.has(roomId)) return
      seen.set(roomId, { emptySince: null }) // it rings once
      if (Math.max(...others.map((person) => person.ms)) > FRESH) return
      if (env.quieted(roomId)) return
      stop() // a quiet card of another room's gives way
      begin(roomId, others, false)
    },

    // Decline, Join, Not now, RING_FOR: the ring (or the quiet card) goes. True when one was up
    stop,

    // Logged out: nothing rings for the rooms that were on screen
    reset() {
      stop()
      seen.clear()
    }
  }
}

// Whoever has been in the call longest: the one who started it if they are still in it, else the
// one there the longest, so the ring says they are in the call, never that they are calling
export function callerOf<P extends RingPerson>(others: P[]): P {
  return others.reduce((a, b) => (b.ms > a.ms ? b : a))
}

// What the phone lets a ring do, from what its owner set: Capy's Sound switch and Busy (a ring that
// is silent still shows), then the phone's own state the native side reads (Android: ringer mode
// and Do Not Disturb; iOS: Silent mode silences the sound by itself, and a Focus can't be read)
export function ringOutput({
  quiet,
  sound,
  busy
}: {
  quiet: boolean
  sound: boolean
  busy: boolean
}): { sound: boolean; vibrate: boolean } {
  if (quiet) return { sound: false, vibrate: false } // 15.16: your other device has the call
  if (busy) return { sound: false, vibrate: false } // 10.7: Busy rings silently
  return { sound, vibrate: true }
}
