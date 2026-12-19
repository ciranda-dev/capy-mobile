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
