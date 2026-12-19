// What QVAC's engine says when a model can't load or run on this phone, as a sentence a person reads
// (NEXT-ROUND-MOBILE-0.0.4 item 18): the notes of a call said "Failed to load model: Failed to
// initialize context", llama.cpp's words for a context it couldn't allocate, which on a phone means
// its memory ran out. The desktop's worker already says a refusal for length as a sentence (its
// fit.js: never "context units"); this is the memory's. Pure: test/ai-errors.test.ts runs it in Node.
// The sentences are t() keys (src/ai/strings.ts).

// The model couldn't get the memory it needs here
export const NO_ROOM =
  'This phone ran out of memory for the notes model. A lighter one may fit (Settings → Notes & AI); the minutes a computer in the room writes show here too.'
// The after-call steps that didn't run once one ran out of memory: they would have too
export const NO_ROOM_REST = 'Not tried: the notes model ran out of memory on this phone.'
// Capy closed while the notes model ran here (iOS ends an app that takes too much): it doesn't start
// by itself again for this call (a tap does)
export const CLOSED =
  'Capy closed while the notes model ran on this phone, so it doesn’t start by itself again. Try again, or pick a lighter model in Settings → Notes & AI.'

// The engine's and the system's words for an allocation that failed: llama.cpp's context and
// buffers, ggml's and Metal's, C++'s bad_alloc, and QVAC's "Failed to load model" around them
const MEMORY =
  /failed to (?:init(?:ialize)?|create|allocate)[\w ]*(?:context|buffer|memory|kv)|failed to load model|out of memory|\bOOM\b|bad_alloc|cannot allocate|unable to allocate|not enough memory|insufficient memory|ggml_metal|metal[\w ]*buffer|memory allocation/i

export function isNoRoom(message: unknown) {
  return typeof message === 'string' && MEMORY.test(message)
}

// { message, noRoom }: the sentence to show (the engine's own words never reach a person when they
// are about memory) and whether it is the memory's
export function humanOf(message: unknown): { message: string; noRoom: boolean } {
  const text = typeof message === 'string' ? message : String(message ?? '')
  if (isNoRoom(text)) return { message: NO_ROOM, noRoom: true }
  return { message: text, noRoom: false }
}
