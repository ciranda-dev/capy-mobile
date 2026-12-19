// 16w (1.0.12): every limit on what a person types, as the worker holds it. The table is the
// worker's own (capy-worker/lib/limits: "A phone's app requires this file as it is"), so a field
// held to it never sends what the worker or another device's apply would refuse. Near the end of
// a limit a line says how much is left, past it how much is over, and the field's form doesn't
// send until it fits: nothing is cut (the desktop's renderer/js/ui/limit.js, the same rules).
import { BYTES, COUNT, TEXT, measure, type Limit } from 'capy-worker/lib/limits'
import { t } from '../i18n'

// BYTES (1.0.15): the sizes the worker and every device's apply hold, read here instead of written
// as numbers of the phone's own: an ordinary message's file (10 MB; over it a file is a big one,
// 13.20), a video message as recorded (10 MB), a voice message's bytes and length
export { BYTES, COUNT, TEXT, measure, type Limit }

// A one-line field takes a little past its limit (a tenth of it, at least this), so a paste a
// little too long stays whole and says how much is over instead of being cut at the limit
const SLACK = 8
// The line shows what is left from a tenth of the limit before its end (at least this many)
const NEAR = 5

export type LimitState = { left: number; over: number; near: boolean }

// What `text` is under `limit`: { left, over, near }, near once the line shows
export function limitState(text: string, limit: Limit): LimitState {
  const { left, over } = measure(text, limit)
  return { left, over, near: over > 0 || left <= Math.max(NEAR, Math.ceil(limit.max / 10)) }
}

// The line for `text` under `limit`: what is left near the end, how much is over past it, or ''
export function limitLine(text: string, limit: Limit) {
  const { left, over, near } = limitState(text, limit)
  if (over > 0) return t('Too long: {count} over the limit', { count: over })
  return near ? t('{count} left', { count: left }) : ''
}

// The counter at a field's end (M6·c): "52 left" near the limit, "12 over" past it, else ''
export function limitCount(text: string, limit: Limit) {
  const { left, over, near } = limitState(text, limit)
  if (over > 0) return t('{count} over', { count: over })
  return near ? t('{count} left', { count: left }) : ''
}

// The most a field takes as typed: its limit and a little more for a one-line field, a field of
// lines says how much is over however much was pasted
export function maxLengthOf(limit: Limit) {
  if (!limit.line) return undefined
  const most = limit.units ?? limit.max
  return most + Math.max(SLACK, Math.ceil(most / 10))
}

export function fitsLimit(text: string, limit: Limit) {
  return measure(text, limit).over === 0
}
