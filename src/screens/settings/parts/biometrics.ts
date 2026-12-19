// Face ID, Touch ID or the fingerprint (Android's BiometricPrompt), as the desktop asks Touch ID
// (bridge.canPromptTouchID / promptTouchID): before the recovery words show, and to unlock Capy.
// expo-local-authentication, as its docs show: hasHardwareAsync + isEnrolledAsync say whether
// there is one to ask, supportedAuthenticationTypesAsync which kind, authenticateAsync asks with
// the system's passcode as the fallback (spec §8). With none enrolled the words fall back to the
// desktop's "Hold to reveal", and the app lock can't be turned on.
import { Platform } from 'react-native'
import * as LocalAuthentication from 'expo-local-authentication'
import { t } from '../../../i18n'

export type Kind = 'face' | 'touch' | 'fingerprint' | null

export async function biometricKind(): Promise<Kind> {
  try {
    if (!(await LocalAuthentication.hasHardwareAsync())) return null
    if (!(await LocalAuthentication.isEnrolledAsync())) return null
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync()
    if (Platform.OS === 'android') return 'fingerprint'
    return types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)
      ? 'face'
      : 'touch'
  } catch {
    return null
  }
}

// "Reveal with Face ID", "Reveal with Touch ID", "Reveal with fingerprint"
export function revealLabel(kind: Kind) {
  if (kind === 'face') return t('Reveal with Face ID')
  if (kind === 'touch') return t('Reveal with Touch ID')
  return t('Reveal with fingerprint')
}

// "Lock Capy with Face ID", … as the switch says it
export function lockLabel(kind: Kind) {
  if (kind === 'face' || (kind === null && Platform.OS === 'ios')) {
    return t('Lock Capy with Face ID')
  }
  if (kind === 'touch') return t('Lock Capy with Touch ID')
  return t('Lock Capy with fingerprint')
}

// Asks; true when it was you. `reason` finishes the system's sentence, as the desktop's does.
// biometricOnly: the face or the finger alone, never the phone's passcode instead (Lock Capy with a
// PIN: the PIN is the way in when the face isn't, not the phone's own code), with the prompt's own
// button for the PIN on iOS (fallbackLabel)
export async function authenticate(
  reason: string,
  options: { biometricOnly?: boolean; fallbackLabel?: string } = {}
) {
  return (await ask(reason, options)) === 'ok'
}

// The same, saying how it ended: 'ok', 'fallback' (the prompt's own button for the other way in
// was pressed: the PIN) or 'failed' (cancelled, not recognised, locked out, none here)
export async function ask(
  reason: string,
  { biometricOnly = false, fallbackLabel }: { biometricOnly?: boolean; fallbackLabel?: string } = {}
): Promise<'ok' | 'fallback' | 'failed'> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: reason,
      cancelLabel: t('Cancel'),
      disableDeviceFallback: biometricOnly,
      // iOS: the prompt's own button for the other way in (the PIN), or none
      fallbackLabel: biometricOnly ? (fallbackLabel ?? '') : undefined,
      // Android: a fingerprint or a 3D face, never a camera's face unlock, when it stands for a PIN
      biometricsSecurityLevel: biometricOnly ? 'strong' : 'weak'
    })
    if (result.success) return 'ok'
    return result.error === 'user_fallback' ? 'fallback' : 'failed'
  } catch {
    return 'failed'
  }
}
