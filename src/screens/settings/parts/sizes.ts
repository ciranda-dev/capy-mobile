export function size(value: number | null | undefined) {
  const bytes = typeof value === 'number' && Number.isFinite(value) ? value : 0
  if (bytes <= 0) return '—'
  if (bytes >= 1e9) return (bytes / 1e9).toFixed(1) + ' GB'
  if (bytes >= 1e7) return Math.round(bytes / 1e6) + ' MB'
  if (bytes >= 1e6) return (bytes / 1e6).toFixed(1) + ' MB'
  return Math.max(1, Math.round(bytes / 1e3)) + ' KB'
}

export function ram(bytes: number | null | undefined) {
  const value = typeof bytes === 'number' && Number.isFinite(bytes) ? bytes : 0
  return value >= 1e9 ? (value / 1e9).toFixed(1) + ' GB' : Math.round(value / 1e6) + ' MB'
}
