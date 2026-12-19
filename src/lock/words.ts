// What the lock says of the phone's own biometric, by kind (expo-local-authentication's): Face ID,
// Touch ID (an iPhone SE) or the fingerprint (Android's BiometricPrompt), and its glyph. The keys
// are the desktop's where it has them (Touch ID) and the phone's own otherwise (src/lock/strings.ts)
import { t } from '../i18n'
import type { Kind } from '../screens/settings/parts/biometrics'

export function bioWords(kind: Kind) {
  if (kind === 'face') {
    return {
      name: t('Face ID'),
      glyph: 'face' as const,
      toOpen: t('Face ID to open'),
      asking: t('Face ID is asking…'),
      failed: t('Face ID didn’t open Capy'),
      again: t('Try Face ID again'),
      use: t('Use Face ID')
    }
  }
  if (kind === 'touch') {
    return {
      name: t('Touch ID'),
      glyph: 'finger' as const,
      toOpen: t('Touch ID to open'),
      asking: t('Touch ID is asking…'),
      failed: t('Touch ID didn’t open Capy'),
      again: t('Try Touch ID again'),
      use: t('Use Touch ID')
    }
  }
  return {
    name: t('Fingerprint'),
    glyph: 'finger' as const,
    toOpen: t('Fingerprint to open'),
    asking: t('Touch the sensor'),
    failed: t('Fingerprint didn’t open Capy'),
    again: t('Try fingerprint again'),
    use: t('Use fingerprint')
  }
}

export type Why = { bio: string; pin: string }

// What the lock says when a screen asks it before something as strong as the words: adding a
// device (M2·d), showing the words (M4·g), or answering for another device (an Accept)
export function gateWhy(kind: Kind, purpose: 'add' | 'words' | 'accept'): Why {
  if (purpose === 'add') {
    return {
      bio:
        kind === 'face'
          ? t(
              'Face ID to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.'
            )
          : kind === 'touch'
            ? t(
                'Touch ID to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.'
              )
            : t(
                'Your fingerprint to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.'
              ),
      pin: t(
        'Enter your PIN to add a device. Adding one is as strong as showing your 24 words, so the lock asks first.'
      )
    }
  }
  if (purpose === 'words') {
    return {
      bio:
        kind === 'face'
          ? t('Face ID to see the words')
          : kind === 'touch'
            ? t('Touch ID to see the words')
            : t('Your fingerprint to see the words'),
      pin: t('Enter your PIN to see the words')
    }
  }
  return {
    bio:
      kind === 'face'
        ? t('Face ID to accept')
        : kind === 'touch'
          ? t('Touch ID to accept')
          : t('Your fingerprint to accept'),
    pin: t('Enter your PIN to accept')
  }
}
