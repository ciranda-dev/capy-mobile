// Reactions on a message (9.1, the desktop's reactions.js): chips under its bubble, the emoji (or
// Capy's face, 10.12) and how many; yours lit, a tap takes yours back or adds it (set-reaction, a
// signed record the worker pushes back as 'reactions'). A long press on a chip shows who reacted
// (who.js): you first, then the others, the first to react first. mobile.css .reacts / .react
import { useState } from 'react'
import { FlatList, Pressable, View } from 'react-native'
import * as bus from '../../../worker/bus'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { getMe } from '../../../store/me'
import { authorOf, nameOf, type Room } from '../../../store/rooms'
import { Avatar, Sheet, T } from '../../../ui'
import { nameOf as emojiName } from '../data/emoji'
import { nameOf as capyName } from '../data/capy'
import { CapyArt, capyIdOf } from './Art'
import { tick } from './native'

export type Reaction = { emoji: string; count: number; keys: string[]; mine: boolean }

const NAMED = 10 // people a label names before "and N more"

export function reactionsOf(room: Room, id: string): Reaction[] {
  const list = room.reactions?.[id]
  return Array.isArray(list)
    ? list.filter((reaction) => reaction && typeof reaction.emoji === 'string')
    : []
}

export function toggleReaction(room: Room, id: string, emoji: string) {
  const mine = reactionsOf(room, id).some((reaction) => reaction.emoji === emoji && reaction.mine)
  bus.send({ type: 'set-reaction', roomId: room.id, messageId: id, emoji, on: !mine })
}

export function reactionName(emoji: string) {
  const id = capyIdOf(emoji)
  return id === null ? emojiName(emoji) || emoji : capyName(id)
}

function isMe(room: Room, key: string) {
  return key === getMe()?.key || !!room.members.get(key)?.me
}

// Who reacted with one emoji: you first, then the others in the order they reacted
export function peopleOf(room: Room, reaction: Reaction) {
  const keys = (Array.isArray(reaction.keys) ? reaction.keys : []).filter(
    (key) => typeof key === 'string'
  )
  return [...keys.filter((key) => isMe(room, key)), ...keys.filter((key) => !isMe(room, key))]
}

function whoOf(room: Room, people: string[]) {
  const names = people.map((key) => (isMe(room, key) ? t('You') : nameOf(room, key)))
  if (names.length > NAMED) {
    return t('{names} and {count} more', {
      names: names.slice(0, NAMED).join(', '),
      count: names.length - NAMED
    })
  }
  if (names.length === 1) return names[0]
  return t('{first} and {second}', { first: names.slice(0, -1).join(', '), second: names.at(-1) })
}

function labelOf(room: Room, reaction: Reaction) {
  const people = peopleOf(room, reaction)
  const emoji = reactionName(reaction.emoji)
  if (people.length === 0) return emoji
  return people.length === 1
    ? t('{name} reacted with {emoji}', { name: whoOf(room, people), emoji })
    : t('{names} reacted with {emoji}', { names: whoOf(room, people), emoji })
}

export function EmojiOf({ emoji, size }: { emoji: string; size: number }) {
  const id = capyIdOf(emoji)
  if (id !== null) return <CapyArt id={id} size={Math.round(size * 1.25)} />
  return (
    <T size={size} lineHeight={Math.round(size * 1.3)}>
      {emoji}
    </T>
  )
}

export function ReactionRow({
  room,
  message,
  mine,
  onWho
}: {
  room: Room
  message: any
  mine: boolean
  onWho: (emoji: string | null) => void
}) {
  const theme = useTheme()
  const list = reactionsOf(room, message.id)
  if (list.length === 0) return null
  return (
    <View
      accessibilityLabel={t('Reactions')}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 4,
        marginTop: 4,
        marginHorizontal: 4,
        justifyContent: mine ? 'flex-end' : 'flex-start'
      }}
    >
      {list.map((reaction) => (
        <Pressable
          key={reaction.emoji}
          accessibilityRole='button'
          accessibilityState={{ selected: !!reaction.mine }}
          accessibilityLabel={labelOf(room, reaction)}
          accessibilityHint={t('Who reacted')}
          onPress={() => toggleReaction(room, message.id, reaction.emoji)}
          onLongPress={() => {
            tick()
            onWho(reaction.emoji)
          }}
          hitSlop={{ top: 8, bottom: 8 }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            minHeight: 30,
            paddingHorizontal: 8,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: reaction.mine ? theme.accent : theme.borderStrong,
            backgroundColor: pressed
              ? theme.rowPressed
              : reaction.mine
                ? theme.accentSoft
                : theme.surface2
          })}
        >
          <EmojiOf emoji={reaction.emoji} size={15} />
          <T size={13} weight={600} color={theme.text}>
            {String(Number.isFinite(reaction.count) ? reaction.count : 0)}
          </T>
        </Pressable>
      ))}
    </View>
  )
}

// Who reacted, for one emoji or (null) every emoji at once, as the desktop's who.js card
export function WhoReacted({
  room,
  messageId,
  emoji,
  onClose
}: {
  room: Room
  messageId: string | null
  emoji: string | null
  onClose: () => void
}) {
  const theme = useTheme()
  const [only, setOnly] = useState<string | null>(emoji)
  const list = messageId ? reactionsOf(room, messageId) : []
  const shown = only === null ? list : list.filter((reaction) => reaction.emoji === only)
  const rows = shown.flatMap((reaction) =>
    peopleOf(room, reaction).map((key) => ({ key, emoji: reaction.emoji }))
  )
  return (
    <Sheet visible={messageId !== null} onClose={onClose}>
      <T size={17} weight={700} style={{ marginBottom: 10 }} accessibilityRole='header'>
        {t('Reactions')}
      </T>
      {list.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {[null, ...list.map((reaction) => reaction.emoji)].map((item) => {
            const on = only === item
            return (
              <Pressable
                key={item ?? 'all'}
                accessibilityRole='button'
                accessibilityState={{ selected: on }}
                accessibilityLabel={item === null ? t('All') : reactionName(item)}
                onPress={() => setOnly(item)}
                style={{
                  minHeight: 34,
                  paddingHorizontal: 12,
                  borderRadius: 999,
                  borderWidth: 1,
                  justifyContent: 'center',
                  borderColor: on ? theme.accent : theme.borderStrong,
                  backgroundColor: on ? theme.accentSoft : theme.surface2
                }}
              >
                {item === null ? (
                  <T size={13} weight={600}>
                    {t('All')}
                  </T>
                ) : (
                  <EmojiOf emoji={item} size={16} />
                )}
              </Pressable>
            )
          })}
        </View>
      ) : null}
      <FlatList
        data={rows}
        keyExtractor={(row) => row.emoji + row.key}
        style={{ maxHeight: 420 }}
        renderItem={({ item }) => {
          const author = authorOf(room, { id: '', at: 0, from: item.key })
          const me = isMe(room, item.key)
          return (
            <View
              accessible
              accessibilityLabel={
                (me ? t('You') : author.name || author.tag) + ', ' + reactionName(item.emoji)
              }
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}
            >
              <Avatar
                name={author.name || author.tag}
                look={author.look}
                photo={author.photo}
                size={34}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={16} weight={600} numberOfLines={1}>
                  {me ? t('You') : author.name || t('Unnamed')}
                </T>
              </View>
              <EmojiOf emoji={item.emoji} size={22} />
            </View>
          )
        }}
      />
    </Sheet>
  )
}
