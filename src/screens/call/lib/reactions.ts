// The call's reactions (8.2), as the desktop's renderer/js/views/call/reactions.js has them: seven in
// the bar; the worker (rules.js) also passes 🙌 💯 🔥 from other apps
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
