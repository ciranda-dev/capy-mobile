// Which identity has opened its account on this phone (its public key, in the settings file, which
// no backup takes). A linked device's account says 'linking' at every start until it has opened
// again (capy-worker's account waits for its base to be writable), so without this the phone went
// back to the link's last card ("You're in · Open Capy") each time Capy started (0.0.2, item 23):
// an identity that opened here before goes straight to its rooms while it opens again.
import * as settings from '../store/settings'

const KEY = 'openedHere'

export const openedBefore = (key: string | null | undefined) => !!key && settings.get(KEY) === key

export function rememberOpened(key: string | null | undefined) {
  if (key && settings.get(KEY) !== key) settings.set(KEY, key, { quiet: true })
}

// "Log out and erase": the key goes from the settings file with the rest of the identity
export function forgetOpened(key: string | null | undefined) {
  if (key && settings.get(KEY) === key) settings.set(KEY, null, { quiet: true })
}
