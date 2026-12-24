import type { Sync } from '../../../store/sync'

export function catchingLine(sync: Sync): [string, { count: number }?] {
  if (sync.opening === 1) return ['Opening 1 room…']
  if (sync.opening > 1) return ['Opening {count} rooms…', { count: sync.opening }]
  if (sync.alone) return ['Nobody from your rooms is online right now. Capy keeps looking.']
  if (!sync.reached) return ['Looking for the people in your rooms…']
  if (sync.fresh === 1) return ['Catching up · 1 new message']
  if (sync.fresh > 1) return ['Catching up · {count} new messages', { count: sync.fresh }]
  return ['Catching up…']
}
