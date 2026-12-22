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

export function gateWhy(kind: Kind, purpose: 'words' | 'send' | 'accept' | 'confirm'): Why {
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
  if (purpose === 'send') {
    return {
      bio:
        kind === 'face'
          ? t('Face ID to send your 24 words')
          : kind === 'touch'
            ? t('Touch ID to send your 24 words')
            : t('Your fingerprint to send your 24 words'),
      pin: t('Enter your PIN to send your 24 words')
    }
  }
  if (purpose === 'confirm') {
    return {
      bio:
        kind === 'face'
          ? t('Face ID to confirm')
          : kind === 'touch'
            ? t('Touch ID to confirm')
            : t('Your fingerprint to confirm'),
      pin: t('Enter your PIN to confirm')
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
