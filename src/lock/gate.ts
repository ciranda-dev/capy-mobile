import * as LocalAuthentication from 'expo-local-authentication'
import { capital, t } from '../i18n'
import { cancelConfirm, confirm } from '../ui/confirm'
import { pinForget } from './pin'
import {
  askBiometric,
  askLock,
  choosePin,
  refresh,
  snapshot,
  subscribe,
  type Method
} from './state'
import { gateWhy } from './words'

// null only when the phone says it has no passcode
async function askPhone(why: string) {
  let level: LocalAuthentication.SecurityLevel | null = null
  try {
    level = await LocalAuthentication.getEnrolledLevelAsync()
  } catch {}
  if (level === LocalAuthentication.SecurityLevel.NONE) return null
  const answer = await askBiometric(why)
  if (answer === 'ok') return true
  if (answer === 'failed' || answer === 'fallback') return false
  if (answer === 'none') return null
  throw new Error('The lock could not ask')
}

export async function askWithoutPin(why: string, title: string) {
  return (
    (await askPhone(why)) ??
    confirm({
      title,
      message: t('This phone has no passcode, so Capy asks you here before it goes on.'),
      action: t('Continue')
    })
  )
}

// one unreadable read can be a passing keychain error, so a second must agree before the PIN is skipped
export async function stillDamaged() {
  try {
    await refresh()
  } catch {}
  return snapshot().pin?.damaged === true
}

function offerNewPin() {
  const relocked = subscribe(() => {
    if (snapshot().locked) cancelConfirm()
  })
  confirm({
    title: t('Capy couldn’t read your PIN'),
    action: t('Set a new PIN'),
    cancel: t('Not now')
  }).then((yes) => {
    relocked()
    if (yes && !snapshot().locked) choosePin('offer')
  })
}

export async function askWordsGate(
  purpose: 'words' | 'send' | 'accept' | 'confirm',
  reason: string,
  ask?: { title: string }
) {
  const why = capital(t(reason))
  let method: Method = snapshot().method
  try {
    method = await refresh()
  } catch {}
  if (method !== 'pin') return askWithoutPin(why, ask?.title ?? why)
  if (snapshot().pin?.damaged !== true || !(await stillDamaged())) {
    return askLock(gateWhy(snapshot().bio, purpose), why)
  }
  const ok = await askWithoutPin(why, ask?.title ?? why)
  if (ok) offerNewPin()
  return ok
}

export async function forgetDamagedPin(why: string) {
  if (!(await askWithoutPin(why, why))) return 'refused'
  return (await pinForget()) ? 'done' : 'failed'
}

// with no passcode the tap itself is the consent, so no second confirm
export async function openWithoutPin() {
  if (!(await stillDamaged())) return false
  if ((await askPhone(capital(t('unlock Capy')))) === false) return false
  choosePin('unlock')
  return true
}
