export function listOf<T = any>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

export function numberOf(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function maybeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function textOf(value: unknown, max = 2000): string {
  if (typeof value === 'string') return value.length > max ? value.slice(0, max) + '…' : value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

export function isObject(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object'
}

export function attempt<T>(fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch (err) {
    console.warn('call:', err)
    return fallback
  }
}
