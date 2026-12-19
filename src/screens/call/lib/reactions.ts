import { t } from '../../../i18n'

export const REACTIONS: [string, () => string][] = [
  ['👍', () => t('Thumbs up')],
  ['👏', () => t('Clap')],
  ['😂', () => t('Laugh')],
  ['❤️', () => t('Love')],
  ['🎉', () => t('Celebrate')],
  ['😮', () => t('Surprised')],
  ['🤔', () => t('Thinking')]
]

const KNOWN = new Set([...REACTIONS.map(([emoji]) => emoji), '🙌', '💯', '🔥'])

export function isReaction(emoji: unknown): emoji is string {
  return typeof emoji === 'string' && KNOWN.has(emoji)
}
