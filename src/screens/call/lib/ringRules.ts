export const RING_FOR = 30000
export const FRESH = 60000
export const EMPTY_FOR = 3000

export type RingPerson = { key: string; ms: number; me?: boolean; huddle?: boolean }

export const isHuddle = (people: { key: string; huddle?: boolean }[]) =>
  people.some((person) => person.huddle === true)

export type Ringing<P extends RingPerson = RingPerson> = {
  id: number
  roomId: string
  others: P[]
  quiet: boolean
  since: number
}

export type RingEnv = {
  now(): number
  quieted(roomId: string): boolean
}

export function createRingRules<P extends RingPerson = RingPerson>(env: RingEnv) {
  let ringing: Ringing<P> | null = null
  let count = 0
  const seen = new Map<string, { emptySince: number | null }>()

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

    changed(roomId: string, people: P[], { here, mine = 0 }: { here: boolean; mine?: number }) {
      const now = env.now()
      const others = people.filter((person) => !person.me)
      const elsewhere = !here && mine > 0
      const huddle = isHuddle(people)
      const known = seen.get(roomId)
      if (people.length === 0 && !here && !elsewhere) {
        if (known && known.emptySince === null) known.emptySince = now
      } else if (known && known.emptySince !== null && now - known.emptySince >= EMPTY_FOR) {
        seen.delete(roomId)
      } else if (known) {
        known.emptySince = null
      }
      const answered = elsewhere && ringing?.roomId === roomId && !ringing.quiet
      if (ringing?.roomId === roomId) {
        if (ringing.quiet) {
          if (elsewhere) ringing = { ...ringing, others }
          else stop()
        } else if (others.length === 0 || here || elsewhere || huddle) stop()
        else ringing = { ...ringing, others }
      }
      if (here || elsewhere) {
        const first = !seen.has(roomId)
        seen.set(roomId, { emptySince: null })
        const show = (first && !env.quieted(roomId)) || answered
        if (elsewhere && show && !ringing) begin(roomId, others, true)
        return
      }
      if ((ringing && !ringing.quiet) || others.length === 0 || seen.has(roomId)) return
      seen.set(roomId, { emptySince: null })
      if (huddle) return
      if (Math.max(...others.map((person) => person.ms)) > FRESH) return
      if (env.quieted(roomId)) return
      stop()
      begin(roomId, others, false)
    },

    stop,

    reset() {
      stop()
      seen.clear()
    }
  }
}

export function callerOf<P extends RingPerson>(others: P[]): P {
  return others.reduce((a, b) => (b.ms > a.ms ? b : a))
}

export function ringOutput({
  quiet,
  sound,
  busy
}: {
  quiet: boolean
  sound: boolean
  busy: boolean
}): { sound: boolean; vibrate: boolean } {
  if (quiet) return { sound: false, vibrate: false }
  if (busy) return { sound: false, vibrate: false }
  return { sound, vibrate: true }
}
