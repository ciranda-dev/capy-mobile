import { BYTES, COUNT, TEXT, cleanName, measure, type Limit } from 'capy-worker/lib/limits'
import { t } from '../i18n'

export { BYTES, COUNT, TEXT, cleanName, measure, type Limit }

const SLACK = 8
const NEAR = 5

export type LimitState = { left: number; over: number; near: boolean }

export function limitState(text: string, limit: Limit): LimitState {
  const { left, over } = measure(text, limit)
  return { left, over, near: over > 0 || left <= Math.max(NEAR, Math.ceil(limit.max / 10)) }
}

export function limitLine(text: string, limit: Limit) {
  const { left, over, near } = limitState(text, limit)
  if (over > 0) return t('Too long: {count} over the limit', { count: over })
  return near ? t('{count} left', { count: left }) : ''
}

export function limitCount(text: string, limit: Limit) {
  const { left, over, near } = limitState(text, limit)
  if (over > 0) return t('{count} over', { count: over })
  return near ? t('{count} left', { count: left }) : ''
}

export function maxLengthOf(limit: Limit) {
  if (!limit.line) return undefined
  const most = limit.units ?? limit.max
  return most + Math.max(SLACK, Math.ceil(most / 10))
}

export function fitsLimit(text: string, limit: Limit) {
  return measure(text, limit).over === 0
}
