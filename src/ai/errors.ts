export const NO_ROOM =
  'This phone ran out of memory for the notes model. A lighter one may fit (Settings → Notes & AI); the minutes a computer in the room writes show here too.'
export const NO_ROOM_REST = 'Not tried: the notes model ran out of memory on this phone.'
export const CLOSED =
  'Capy closed while the notes model ran on this phone, so it doesn’t start by itself again. Try again, or pick a lighter model in Settings → Notes & AI.'

const MEMORY =
  /failed to (?:init(?:ialize)?|create|allocate)[\w ]*(?:context|buffer|memory|kv)|failed to load model|out of memory|\bOOM\b|bad_alloc|cannot allocate|unable to allocate|not enough memory|insufficient memory|ggml_metal|metal[\w ]*buffer|memory allocation/i

export function isNoRoom(message: unknown) {
  return typeof message === 'string' && MEMORY.test(message)
}

export function humanOf(message: unknown): { message: string; noRoom: boolean } {
  const text = typeof message === 'string' ? message : String(message ?? '')
  if (isNoRoom(text)) return { message: NO_ROOM, noRoom: true }
  return { message: text, noRoom: false }
}
