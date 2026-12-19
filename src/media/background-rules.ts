export type BackgroundMode = 'off' | 'blur' | 'image'
export type BackgroundPick = {
  mode: BackgroundMode
  strength: 'light' | 'strong'
  image: string
}
export type EngineMode = 'off' | 'light' | 'strong' | 'image'

export const BUNDLED_IDS = ['mist', 'linen', 'lamp', 'dusk']
export const DEFAULT_PICK: BackgroundPick = { mode: 'off', strength: 'light', image: 'mist' }
export const OWN_ID = /^[a-z0-9-]{1,40}$/

export function pickOf(raw: any): BackgroundPick {
  const mode: BackgroundMode = raw?.mode === 'blur' || raw?.mode === 'image' ? raw.mode : 'off'
  const strength = raw?.strength === 'strong' ? 'strong' : 'light'
  const image =
    typeof raw?.image === 'string' &&
    (BUNDLED_IDS.includes(raw.image) ||
      (raw.image.startsWith('own:') && OWN_ID.test(raw.image.slice(4))))
      ? raw.image
      : 'mist'
  return { mode, strength, image }
}

export function moduleModeOf(pick: BackgroundPick): EngineMode {
  if (pick.mode === 'blur') return pick.strength
  if (pick.mode === 'image') return 'image'
  return 'off'
}

export function labelOf(pick: BackgroundPick): string {
  if (pick.mode === 'blur') return pick.strength === 'strong' ? 'Strong blur' : 'Light blur'
  if (pick.mode === 'image') return 'Picture'
  return 'Off'
}

export function frameAllowed(picked: EngineMode, applied: EngineMode, frame: Uint8Array): boolean {
  if (picked === 'off' && applied === 'off') return true
  return frame.length > 16 && frame[10] === 1
}
