export type VideoCounts = {
  read: number
  encoded: number
  dropped: number
  keys: number
  bytes: number
  came: number
  waited: number
  drawn: number
  gap: number
  asks: number
  opusOut: number
  opusIn: number
}

export function noCounts(): VideoCounts {
  return {
    read: 0,
    encoded: 0,
    dropped: 0,
    keys: 0,
    bytes: 0,
    came: 0,
    waited: 0,
    drawn: 0,
    gap: 0,
    asks: 0,
    opusOut: 0,
    opusIn: 0
  }
}
