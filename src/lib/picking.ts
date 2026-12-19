// The system's pickers (files, photos and videos, the camera), opened as src/ui/present.ts says:
// once every sheet is gone and one at a time. A picker that fails says so in a sentence of Capy's
// own, in the person's language; what the system said goes only to the error log (redacted, kept
// on this phone for a report), never to the screen.
import { t } from '../i18n'
import { isPickInProgress, presentPicker, rawOf } from '../ui/present'
import { capture } from '../screens/settings/errors'

// A failure already said in Capy's words (through t()): shown as it is
export class PickError extends Error {}

// expo-document-picker still waits for a pick iOS never showed: only a new start of Capy clears it
export const STUCK = 'Capy couldn’t open your files. Close Capy and open it again.'

// Opens `open` when its turn comes; null when it didn't open (a second tap on the way to the first
// one). Throws a PickError whose message is `said()`, or `stuck()` (STUCK by default)
export async function opened<T>(
  what: string,
  open: () => Promise<T>,
  said: () => string,
  stuck: () => string = () => t(STUCK)
): Promise<T | null> {
  try {
    const result = await presentPicker(open)
    return result.ran ? result.value : null
  } catch (err) {
    if (err instanceof PickError) throw err
    capture({ source: 'window', message: `${what}: ${rawOf(err)}` })
    throw new PickError(isPickInProgress(err) ? stuck() : said())
  }
}
