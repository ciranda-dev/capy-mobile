import { useEffect, useState } from 'react'
import { t } from '../../../i18n'

const HOUR = 60 * 60 * 1000
const TICK = 10 * 1000

export type Clock = { text: string; title: string; soon: boolean; at: number | null }

export function eraseClock(
  secure: { eraseAt?: unknown } | null | undefined,
  inCall = false,
  now = Date.now()
): Clock {
  const at = Number(secure?.eraseAt)
  if (!Number.isFinite(at) || at <= 0) {
    const text = inCall ? t('Erases when the call ends') : ''
    return { text, title: text, soon: false, at: null }
  }
  const left = at - now
  const soon = left < HOUR
  const time = timeLeft(left)
  if (inCall) {
    const latest = t('Erases when the call ends, or in {time} at the latest', { time })
    return { text: soon ? latest : t('Erases when the call ends'), title: latest, soon, at }
  }
  const text = left <= 0 ? t('Erasing now…') : t('Erases in {time}', { time })
  return { text, title: text, soon, at }
}

function timeLeft(ms: number) {
  if (ms < 60000) return t('under a minute')
  const minutes = Math.ceil(ms / 60000)
  if (minutes < 60) return t('{count} min', { count: minutes })
  const hours = Math.floor(minutes / 60)
  if (minutes % 60 === 0) return t('{count} h', { count: hours })
  return t('{hours} h {minutes} min', { hours, minutes: minutes % 60 })
}

export function eraseRule() {
  return t('This room is erased when its call ends, or 24 hours after it was made.')
}

export function useClockTick(on: boolean) {
  const [, setNow] = useState(0)
  useEffect(() => {
    if (!on) return
    const timer = setInterval(() => setNow(Date.now()), TICK)
    return () => clearInterval(timer)
  }, [on])
}
