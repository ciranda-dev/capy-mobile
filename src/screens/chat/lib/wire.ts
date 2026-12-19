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
