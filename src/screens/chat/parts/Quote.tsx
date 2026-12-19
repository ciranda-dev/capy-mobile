// The quote at the top of a reply's bubble (9.1, the desktop's replies.js quoteBlock): the message
// it answers, live from the room when it's loaded here (else as the worker quoted it), its author
// and one line of it; a tap jumps to it. mobile.css .quote
import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { T } from '../../../ui'
import { nameOf, type Room } from '../../../store/rooms'
import { summaryOf } from '../lib/words'
import { useChatColors } from './colors'

// A loaded message by id: the history is sorted by id
export function findMessage(room: Room, id: unknown) {
  if (typeof id !== 'string') return null
  const history = room.history
  let lo = 0
  let hi = history.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (history[mid].id === id) return history[mid]
    if (history[mid].id < id) lo = mid + 1
    else hi = mid - 1
  }
  return null
}

export function Quote({
  room,
  message,
  mine,
  onJump,
  onLongPress
}: {
  room: Room
  message: any
  mine: boolean
  onJump: (id: string) => void
  onLongPress?: () => void
}) {
  const theme = useTheme()
  const colors = useChatColors()
  const original = findMessage(room, message.reply) || message.quote
  const box = {
    borderLeftWidth: 0,
    borderStartWidth: 3,
    borderColor: mine ? theme.onAccent : theme.accent,
    backgroundColor: mine ? colors.mineShade : `rgba(${theme.accentRgb},0.12)`,
    borderRadius: 8,
    paddingVertical: 5,
    paddingHorizontal: 8,
    marginBottom: 6
  }
  const ink = mine ? theme.onAccent : theme.text
  if (!original) {
    return (
      <View style={box}>
        <T size={13} color={ink} style={{ fontStyle: 'italic' }}>
          {t('Replying to a message that isn’t here')}
        </T>
      </View>
    )
  }
  const name = original.mine ? t('You') : nameOf(room, original.from)
  const text = summaryOf(original)
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={t('Replying to {name}: {text}. Show it', { name, text })}
      onPress={() => onJump(original.id)}
      onLongPress={onLongPress}
      style={box}
    >
      <T size={12} weight={700} color={ink} numberOfLines={1}>
        {name}
      </T>
      <T size={13} color={ink} numberOfLines={1} style={{ opacity: mine ? 0.9 : 0.85 }}>
        {text}
      </T>
    </Pressable>
  )
}
