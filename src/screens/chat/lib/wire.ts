// The chat's own listeners on the worker's pipe, wired once (the rooms' are src/store/rooms.ts's):
// the sends on their way, a message's files, the clips' pieces, the GIFs sent from here, the
// translations made here (1.0.21)
import { wire as wireSends } from './sends'
import { wire as wireFiles } from './files'
import { wire as wireClips } from './clips'
import { wire as wireGifs } from './gifs'
import { wire as wireShots } from './screenshots'
import { wire as wireTranslations } from './translate'

let wired = false
export function wire() {
  if (wired) return
  wired = true
  wireSends()
  wireFiles()
  wireClips()
  wireGifs()
  wireShots()
  wireTranslations()
}
