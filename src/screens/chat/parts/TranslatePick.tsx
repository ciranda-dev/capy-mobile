// The languages a message's translation picks from (1.0.21, the design's translate-message.md §4
// and §10): Translate to… (from its actions) sets the language messages go to on this phone and
// translates this one; Pick it… (when the worklet couldn't tell) says which language this message
// is in, for this message only. The caption languages, each named in its own, the one in use ticked;
// a language whose model isn't on this phone still shows (the bubble then says so). Only the screen
// on top shows it, so a thread over its room never opens two.
import { useIsFocused } from '@react-navigation/native'
import { t } from '../../../i18n'
import * as settings from '../../../store/settings'
import type { Room } from '../../../store/rooms'
import { CAPTION_LANGUAGES } from '../../../ai/captions'
import { MenuSheet } from '../../../ui'
import { findMessage } from './Quote'
import { keyOf, picking, target, translate, translations } from '../lib/translate'

export function TranslatePick({ room }: { room: Room }) {
  const focused = useIsFocused()
  const pick = picking.use()
  const message =
    focused && pick && pick.roomId === room.id ? findMessage(room, pick.messageId) : null
  const kept = message ? translations.get(keyOf(room.id, message.id)) : undefined
  const from = pick?.side === 'from'
  const current = from ? kept?.from : target()
  return (
    <MenuSheet
      visible={!!message && !room.secure}
      onClose={() => picking.set(null)}
      title={from ? t('This message is in') : t('Translate to')}
      items={CAPTION_LANGUAGES.map((language) => ({
        label: language.label,
        checked: language.id === current,
        run: () => {
          if (!message) return
          if (from) {
            translate(room, message, { to: kept?.to ?? target(), from: language.id })
          } else {
            settings.set('translateTo', language.id)
            translate(room, message, { to: language.id })
          }
        }
      }))}
    />
  )
}
