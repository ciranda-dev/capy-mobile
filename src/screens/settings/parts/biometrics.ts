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

export function revealLabel(kind: Kind) {
  if (kind === 'face') return t('Reveal with Face ID')
  if (kind === 'touch') return t('Reveal with Touch ID')
  return t('Reveal with fingerprint')
}

export function lockLabel(kind: Kind) {
  if (kind === 'face' || (kind === null && Platform.OS === 'ios')) {
    return t('Lock Capy with Face ID')
  }
  if (kind === 'touch') return t('Lock Capy with Touch ID')
  return t('Lock Capy with fingerprint')
}

// biometricOnly so the phone's passcode never stands in for Capy's PIN
export async function authenticate(
  reason: string,
  options: { biometricOnly?: boolean; fallbackLabel?: string } = {}
) {
  return (await ask(reason, options)) === 'ok'
}

export async function ask(
  reason: string,
  { biometricOnly = false, fallbackLabel }: { biometricOnly?: boolean; fallbackLabel?: string } = {}
): Promise<'ok' | 'fallback' | 'failed'> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: reason,
      cancelLabel: t('Cancel'),
      disableDeviceFallback: biometricOnly,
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
