// The pure part of the background effect's setting (background.ts; design-1.0.20
// background-effects.md §6 and §8e): the pick's shape, the engine's mode for it, and whether a
// camera frame may be encoded. No React Native import, so test/background.test.ts runs it in Node.

export type BackgroundMode = 'off' | 'blur' | 'image'
export type BackgroundPick = {
  mode: BackgroundMode
  strength: 'light' | 'strong'
  image: string // 'mist' | 'linen' | 'lamp' | 'dusk' | 'own:<id>'
}
export type EngineMode = 'off' | 'light' | 'strong' | 'image'

export const BUNDLED_IDS = ['mist', 'linen', 'lamp', 'dusk']
export const DEFAULT_PICK: BackgroundPick = { mode: 'off', strength: 'light', image: 'mist' }
export const OWN_ID = /^[a-z0-9-]{1,40}$/

// The setting as kept (anything else reads as its default: Off)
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

// The engine's mode for a pick
export function moduleModeOf(pick: BackgroundPick): EngineMode {
  if (pick.mode === 'blur') return pick.strength
  if (pick.mode === 'image') return 'image'
  return 'off'
}

// What the rows and the cell say: 'Off', 'Light blur', 'Strong blur' or 'Picture' (English keys)
export function labelOf(pick: BackgroundPick): string {
  if (pick.mode === 'blur') return pick.strength === 'strong' ? 'Strong blur' : 'Light blur'
  if (pick.mode === 'image') return 'Picture'
  return 'Off'
}

// Whether a camera frame may be encoded for a call: a raw one only while nothing is picked and the
// engine was told Off; while an effect is picked (or the engine still draws one), only a frame the
// engine processed, which capy-media marks in the header's byte 10. Fail closed from the tap on
export function frameAllowed(picked: EngineMode, applied: EngineMode, frame: Uint8Array): boolean {
  if (picked === 'off' && applied === 'off') return true
  return frame.length > 16 && frame[10] === 1
}
