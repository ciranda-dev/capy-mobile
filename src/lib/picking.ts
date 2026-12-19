import { t } from '../i18n'
import { isPickInProgress, presentPicker, rawOf } from '../ui/present'
import { capture } from '../screens/settings/errors'

export class PickError extends Error {}

// expo-document-picker keeps waiting for a pick iOS never showed until Capy restarts
export const STUCK = 'Capy couldn’t open your files. Close Capy and open it again.'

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
