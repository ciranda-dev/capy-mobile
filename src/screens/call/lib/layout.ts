// The stage's rows on a phone held upright (spec §4 "Call": balanced rows, 2 → 1×2, 3 → 1+2,
// 4 → 2×2, 5 → 2+2+1, the desktop's rule turned for a tall, narrow stage): two tiles a row, a lone
// tile taking the whole width, the rows sharing the stage's height. The desktop sizes 16:10 tiles
// for a wide window (call.js columnsFor); on a 6-inch portrait screen that leaves most of it empty,
// so the phone fills it. From 9 people on, three a row, the rows as even
// as they can be (10 → 3+3+2+2).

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

// The tiles of each row, in order
export function splitRows<T>(items: T[]): T[][] {
  const out: T[][] = []
  let at = 0
  for (const size of rowsFor(items.length)) {
    out.push(items.slice(at, at + size))
    at += size
  }
  return out
}
