export function rowsFor(count: number): number[] {
  if (count <= 0) return []
  if (count === 1) return [1]
  if (count === 2) return [1, 1]
  if (count === 3) return [1, 2]
  if (count <= 8) {
    const rows = Array(Math.floor(count / 2)).fill(2)
    if (count % 2) rows.push(1)
    return rows
  }
  const rows = Math.ceil(count / 3)
  const base = Math.floor(count / rows)
  const extra = count % rows
  return Array.from({ length: rows }, (_, i) => base + (i < extra ? 1 : 0))
}

export function splitRows<T>(items: T[]): T[][] {
  const out: T[][] = []
  let at = 0
  for (const size of rowsFor(items.length)) {
    out.push(items.slice(at, at + size))
    at += size
  }
  return out
}
