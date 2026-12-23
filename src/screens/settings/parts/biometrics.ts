import { Platform } from 'react-native'
import * as LocalAuthentication from 'expo-local-authentication'
import { t } from '../../../i18n'

export type Kind = 'face' | 'touch' | 'fingerprint' | null

const NO_PASSCODE = ['not_enrolled', 'passcode_not_set']
const REFUSED = ['user_cancel', 'authentication_failed', 'lockout']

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

export async function ask(
  reason: string,
  { biometricOnly = false, fallbackLabel }: { biometricOnly?: boolean; fallbackLabel?: string } = {}
): Promise<'ok' | 'fallback' | 'failed' | 'none' | 'unavailable' | 'error'> {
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
    if (result.error === 'user_fallback') return 'fallback'
    if (NO_PASSCODE.includes(result.error)) return 'none'
    if (result.error === 'not_available') return 'unavailable'
    return REFUSED.includes(result.error) ? 'failed' : 'error'
  } catch {
    return 'error'
  }
}
