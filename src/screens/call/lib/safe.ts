// The desktop's renderer/js/safe.js helpers the call's code leans on: whatever shape a peer's app
// sent, what is drawn from it is a list, a finite number or text of a bounded length.

export function listOf<T = any>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

export function numberOf(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function maybeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

// Text of at most `max` characters: a peer's number, object or null becomes '' (or its string,
// for a number), never "[object Object]" and never a megabyte in a line
export function textOf(value: unknown, max = 2000): string {
  if (typeof value === 'string') return value.length > max ? value.slice(0, max) + '…' : value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

export function isObject(value: unknown): value is Record<string, any> {
  return !!value && typeof value === 'object'
}

// Runs fn and gives its result, or the fallback (and the error in the log) when it throws: one
// broken record from a peer costs that record, not the screen
export function attempt<T>(fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch (err) {
    console.warn('call:', err)
    return fallback
  }
}
