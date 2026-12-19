// The line under a message that has replies in a thread (12.10, the desktop's messages.js
// threadLine): the faces of who replied (up to three), "3 replies · 2 min" and, with news in it,
// "2 new"; a tap opens the thread. mobile.css .thread
import { useEffect, useState } from 'react'
import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { getMe } from '../../../store/me'
import { authorOf, threadUnread, type Room, type Thread } from '../../../store/rooms'
import { sinceOf } from '../../../store/format'
import { Avatar, T } from '../../../ui'

// The thread lines say how long ago their last reply was: they redraw every 30 s
function useNow(every = 30000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every)
    return () => clearInterval(timer)
  }, [every])
  return now
}

export function ThreadLine({
  room,
  rootId,
  thread,
  mine,
  onOpen
}: {
  room: Room
  rootId: string
  thread: Thread
  mine: boolean
  onOpen: () => void
}) {
  const theme = useTheme()
  const now = useNow()
  const count = thread.replies.length
  const unread = threadUnread(room, thread, rootId)
  const replies = count === 1 ? t('1 reply') : t('{count} replies', { count })
  const when = thread.last ? sinceOf(thread.last.at, now) : ''
  const label =
    t('Open the thread: {replies}, last reply {when}', { replies, when }) +
    (unread > 0 ? ', ' + t('{count} new', { count: unread }) : '')
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onOpen}
      hitSlop={{ top: 8, bottom: 8 }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 4,
        marginHorizontal: 4,
        minHeight: 26,
        alignSelf: mine ? 'flex-end' : 'flex-start'
      }}
    >
      <View style={{ flexDirection: 'row' }}>
        {thread.people.slice(0, 3).map((key, i) => {
          const author = authorOf(room, { id: '', at: 0, from: key, mine: key === getMe()?.key })
          return (
            <View
              key={key}
              style={{
                marginEnd: -5,
                zIndex: 3 - i,
                borderRadius: 10,
                borderWidth: 1.5,
                borderColor: theme.bg
              }}
            >
              <Avatar
                name={author.name || author.tag}
                look={author.look}
                photo={author.photo}
                size={18}
              />
            </View>
          )
        })}
      </View>
      <T size={12.5} weight={600} color={theme.accent} style={{ marginStart: 6 }}>
        {replies + ' · ' + when}
      </T>
      {unread > 0 ? (
        <View
          style={{
            minWidth: 18,
            height: 18,
            paddingHorizontal: 7,
            borderRadius: 9,
            backgroundColor: theme.accent,
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <T size={11} weight={700} color={theme.onAccent} lineHeight={14}>
            {t('{count} new', { count: unread })}
          </T>
        </View>
      ) : null}
    </Pressable>
  )
}
