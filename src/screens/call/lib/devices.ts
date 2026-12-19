export type MineLike = { since: number; speaking: boolean; video: boolean; screen: boolean }

export type DeviceTile = {
  tile: string
  n: number
  since: number
  speaking: boolean
  video: boolean
  screen: boolean
}

export function deviceTiles(mine: readonly MineLike[]): DeviceTile[] {
  return mine.map((device, i) => ({
    tile: 'device:' + (i + 1),
    n: i + 1,
    since: device.since,
    speaking: device.speaking === true,
    video: device.video === true,
    screen: device.screen === true
  }))
}

export function aloneIn(others: number, mine: number) {
  return others === 0 && mine === 0
}
