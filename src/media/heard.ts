// What a call keeps of the voices and pictures that come in (media/call.ts), from the worker's `call`
// every second: anything that came from a key it doesn't list is let go of. 15.16: your other devices
// in the call (its `mine`) send from your own identity key, so that key is kept too while one of them
// is in the call, with its camera or its screen while one of them sends it. Pure: the unit tests run
// it in Node (test/call-devices.test.ts).

type Mine = { video?: unknown; screen?: unknown }

type Sent = { key?: unknown; me?: unknown; video?: unknown; screen?: unknown }

export function heardOf(people: readonly Sent[], mine: readonly Mine[]) {
  const voices = new Set<string>()
  const camera = new Set<string>()
  const screen = new Set<string>()
  let me: string | null = null
  for (const person of people) {
    if (!person || typeof person.key !== 'string') continue
    if (person.me === true) {
      me = person.key
      continue
    }
    voices.add(person.key)
    if (person.video === true) camera.add(person.key)
    if (person.screen === true) screen.add(person.key)
  }
  if (me && mine.length > 0) {
    voices.add(me)
    if (mine.some((device) => device.video === true)) camera.add(me)
    if (mine.some((device) => device.screen === true)) screen.add(me)
  }
  return { voices, camera, screen }
}
