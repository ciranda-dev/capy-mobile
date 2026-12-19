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
