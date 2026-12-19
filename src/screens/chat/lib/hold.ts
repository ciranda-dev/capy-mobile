// The composer's camera button held down (0.0.3 item 5, the desktop's chat/hold.js and the hold of
// recorder.js): a video message recorded at once, for as long as it's held, stopped into the review
// when it's let go (0.0.4 item 10, the desktop's 1.0.16: Discard, Record again and Send; it never
// goes by itself, as a held voice message doesn't), thrown away when the finger slides away first
// (as a voice message's hold does) or Capy leaves the screen. These are its rules with no clock or
// screen of their own (parts/HoldRecorder.tsx runs them; test/hold.test.ts checks them).
export const HOLD_MS = 300 // a press held this long records; shorter is a tap: the camera panel
export const SLIDE_CANCEL = 110 // dp toward the field's start that throws it away (Composer's CANCEL)
export const MIN_HELD_MS = 1000 // recorder.js: a hold let go sooner keeps nothing, a slip of the finger
export const MAX_MS = 120_000 // recorder.js MAX_SECONDS: the most a video message holds
export const NEAR_MS = 30_000 // the time left shows from here, as a voice message's does

// Slid far enough toward the start of the field (the left, the right in Arabic) to throw it away
export function slidAway(dx: number, rtl: boolean) {
  return dx * (rtl ? -1 : 1) < -SLIDE_CANCEL
}

// The time left, once it is near the end; null before
export function timeLeft(elapsed: number): number | null {
  const left = MAX_MS - elapsed
  return left <= NEAR_MS ? Math.max(0, left) : null
}

// It stops by itself here, into the review (recorder.js since 1.0.15: stop('review'), a hold's too)
export function atLimit(elapsed: number) {
  return elapsed >= MAX_MS
}

export type HoldPhase = 'opening' | 'recording' | 'stopping'

// The finger came off the button. 'discard': slid away, nothing goes; 'panel': the camera was still
// waking up, so nothing was recorded and the camera panel opens on Video to record with its own
// button (hold.js); 'short': a slip, nothing is kept; 'review': it stops into the camera panel's
// review, to play it and Send it, Record again or Discard it (nothing goes before Send)
export function onLetGo({
  phase,
  cancel,
  elapsed
}: {
  phase: HoldPhase
  cancel: boolean
  elapsed: number
}): 'discard' | 'panel' | 'short' | 'review' | 'none' {
  if (phase === 'stopping') return 'none'
  if (cancel) return 'discard'
  if (phase === 'opening') return 'panel'
  if (elapsed < MIN_HELD_MS) return 'short'
  return 'review'
}
