// a linked device says 'linking' at every start until it opens again, so without this it shows the link card
import * as settings from '../store/settings'

const KEY = 'openedHere'

export const openedBefore = (key: string | null | undefined) => !!key && settings.get(KEY) === key

export function rememberOpened(key: string | null | undefined) {
  if (key && settings.get(KEY) !== key) settings.set(KEY, key, { quiet: true })
}

export function forgetOpened(key: string | null | undefined) {
  if (key && settings.get(KEY) === key) settings.set(KEY, null, { quiet: true })
}
