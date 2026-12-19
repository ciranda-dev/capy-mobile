import { useEffect, useState } from 'react'
import { native } from './native'
import { setEar } from './ear'

export type Reading = 'near' | 'far' | 'away' | 'error'

let known: boolean | null = null
let asking: Promise<boolean> | null = null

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
