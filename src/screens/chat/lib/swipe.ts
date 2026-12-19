export const SWIPE = 56
export const MOST = SWIPE * 1.4
export const START = 12
export const EDGE = 28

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

// not the gesture's x0: PanResponder sets it at the grant, so it is 0 in onMoveShouldSetPanResponder
export function startOf({ moveX, dx }: { moveX: number; dx: number }) {
  return moveX - dx
}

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

export function followOf(dx: number, rtl: boolean) {
  const toward = Math.max(0, Math.min(MOST, rtl ? -dx : dx))
  return rtl ? -toward : toward
}

export function armedAt(shift: number) {
  return Math.abs(shift) >= SWIPE
}
