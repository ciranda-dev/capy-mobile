// Handset mode's sensor (0.0.11, design-1.0.21/handset-mode.md): the phone's proximity sensor, read
// by modules/capy-media only while a call asks for it (call.ts: a call running, Settings' Handset
// mode on, the camera off). The native side turns the screen off at the ear by itself (iOS's
// proximity monitoring, Android's PROXIMITY_SCREEN_OFF_WAKE_LOCK) and says each reading here:
//   'near' / 'far'  the sensor's own state
//   'away'          Capy left the screen for real (the phone slept, another app came up): nothing is
//                   read until Capy is in front again, when the sensor's state is said once more
//   'error'         it couldn't be read again: handset mode stops for the call
// Two things listen: the call, which moves the sound (handset-rules.ts), and the lock (through
// ear.ts, lock/state.ts), for which the screen off at the ear is no time away. Nothing of it is kept,
// logged or sent: the readings live in this module's memory and go with the call.
import { useEffect, useState } from 'react'
import { native } from './native'
import { setEar } from './ear'

export type Reading = 'near' | 'far' | 'away' | 'error'

// ---- whether this phone has the sensor (the native module's answer, never guessed)

let known: boolean | null = null
let asking: Promise<boolean> | null = null

// Whether this build can do handset mode at all (a native build before 0.0.11 has no functions
// for it: then Settings shows nothing of it, rather than saying this phone has no sensor)
export function handsetBuild(): boolean {
  return !!native?.hasProximity && !!native.startProximity
}

export function hasProximity(): Promise<boolean> {
  if (known !== null) return Promise.resolve(known)
  if (!handsetBuild()) {
    known = false
    return Promise.resolve(false)
  }
  if (!asking) {
    asking = native!.hasProximity!().then(
      (has) => (known = has === true),
      () => (known = false)
    )
  }
  return asking
}

// Settings' cell: null until the native module answered
export function useHasProximity(): boolean | null {
  const [has, setHas] = useState(known)
  useEffect(() => {
    let live = true
    hasProximity().then((value) => {
      if (live) setHas(value)
    })
    return () => {
      live = false
    }
  }, [])
  return has
}

// ---- the sensor, for the call

// Starts reading the sensor; resolves its stop, or null when this phone has none or it couldn't
// start (handset mode then does nothing for this call, and says nothing). The stop turns the
// screen back on at once, also at the ear (the switch went off, the call ended)
export async function startSensor(fn: (reading: Reading) => void): Promise<(() => void) | null> {
  if (!(await hasProximity())) return null
  const subscription = native!.addListener('onProximity', ({ state }: { state: string }) => {
    const reading: Reading | null =
      state === 'near' || state === 'far' || state === 'away' || state === 'error' ? state : null
    if (!reading) return
    if (reading === 'near') setEar(true)
    else setEar(false, reading !== 'far')
    fn(reading)
  })
  let started = false
  try {
    started = (await native!.startProximity!()) === true
  } catch {}
  if (!started) {
    subscription.remove()
    native!.stopProximity?.()
    setEar(false)
    return null
  }
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    subscription.remove()
    native!.stopProximity?.()
    setEar(false)
  }
}
