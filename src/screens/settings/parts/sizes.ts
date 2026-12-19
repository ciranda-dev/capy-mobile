// Sizes as Notes & AI says them, the desktop's own rule (views/settings/notes.js size): bytes of
// 10^9 and 10^6, as every size on the page is. 82e6 → "82 MB", 1.06e9 → "1.1 GB", 4.2e6 → "4.2 MB",
// 300e3 → "300 KB"; nothing (or what isn't a size) is a dash
export function size(value: number | null | undefined) {
  const bytes = typeof value === 'number' && Number.isFinite(value) ? value : 0
  if (bytes <= 0) return '—'
  if (bytes >= 1e9) return (bytes / 1e9).toFixed(1) + ' GB'
  if (bytes >= 1e7) return Math.round(bytes / 1e6) + ' MB'
  if (bytes >= 1e6) return (bytes / 1e6).toFixed(1) + ' MB'
  return Math.max(1, Math.round(bytes / 1e3)) + ' KB'
}

// A phone's memory in GB of 10^9 bytes (makers say GiB as "GB": 8 GiB reads "9 GB" here, as the
// desktop says a computer's)
export function ram(bytes: number | null | undefined) {
  const value = typeof bytes === 'number' && Number.isFinite(bytes) ? bytes : 0
  return value >= 1e9 ? (value / 1e9).toFixed(1) + ' GB' : Math.round(value / 1e6) + ' MB'
}
