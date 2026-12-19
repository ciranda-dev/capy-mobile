// Swiping a message to reply (0.0.4 item 1, parts/Bubble.tsx): the rules of the gesture, plain
// (test/swipe.test.ts), and a drag inside a bubble that is its own (a voice message's waveform
// seeking), which is never taken for a swipe (`horizontal`). While a row is being swiped its list
// holds still: lib/compose.ts `swiping`, read by MessageList and ThreadScreen.

export const SWIPE = 56 // dp the bubble moves before a let-go replies
export const MOST = SWIPE * 1.4 // and no further
export const START = 12 // dp toward the middle before the row takes the touch
export const EDGE = 28 // dp from the screen's edge where the system's back gesture begins

// Drags a bubble's own control is running: the swipe leaves them alone
let owners = 0
export const horizontal = {
  take() {
    owners++
    let done = false
    return () => {
      if (done) return
      done = true
      owners = Math.max(0, owners - 1)
    }
  },
  taken: () => owners > 0
}

// Where the finger went down: where it is now (moveX) less how far it went (dx). Never the gesture's
// x0: React Native's PanResponder sets that at the grant ("the screen coordinates of the responder
// grant"), so while onMoveShouldSetPanResponder decides whether the row takes the touch it is still
// 0, every drag looked like one from the screen's edge, and no swipe ever began
export function startOf({ moveX, dx }: { moveX: number; dx: number }) {
  return moveX - dx
}

// Does a drag of (dx, dy), the finger now at moveX on a screen `width` wide, start a swipe to reply?
// Toward the middle (the right, the left in Arabic), clearly sideways, and not from the edge the
// back gesture starts at (the start side on iOS; either side on Android, whose back gesture is at
// both). The fields are PanResponder's gesture state as onMoveShouldSetPanResponder gets it
export function startsSwipe({
  dx,
  dy,
  moveX,
  width,
  rtl,
  android
}: {
  dx: number
  dy: number
  moveX: number
  width: number
  rtl: boolean
  android: boolean
}) {
  const toward = rtl ? -dx : dx
  if (toward <= START || Math.abs(dx) <= Math.abs(dy) * 2) return false
  const x0 = startOf({ moveX, dx })
  const fromStart = rtl ? width - x0 : x0
  const fromEnd = width - fromStart
  if (fromStart < EDGE) return false
  if (android && fromEnd < EDGE) return false
  return true
}

// How far the bubble follows a drag of dx (toward the middle only, at most MOST), signed for
// translateX (negative in Arabic)
export function followOf(dx: number, rtl: boolean) {
  const toward = Math.max(0, Math.min(MOST, rtl ? -dx : dx))
  return rtl ? -toward : toward
}

// Far enough to reply on letting go
export function armedAt(shift: number) {
  return Math.abs(shift) >= SWIPE
}
