// 15.16 on the phone: your other devices in a call (the worker's `mine`, presence.js) are you, never
// someone else. They take no seat of their own, ring nothing, and the header counts you once; each
// is a tile of yours on the stage, "You (other device)", as the desktop's call.js stageItems draws
// them. What they send comes from your own identity key (the worker names a frame by the identity
// its connection proved), so a tile draws what that key sends, and its screen is a share like
// anyone's. Pure: the unit tests run it in Node (test/call-devices.test.ts).

export type MineLike = { since: number; speaking: boolean; video: boolean; screen: boolean }

export type DeviceTile = {
  tile: string // 'device:<n>'
  n: number // 1 first, in the order the worker lists them (first in first)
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

// Whether you are alone in your call: nobody else, and none of your other devices (one of those
// joining ends the wait and the ringback too, as on the desktop: it is you, but you're not alone)
export function aloneIn(others: number, mine: number) {
  return others === 0 && mine === 0
}
