import { memo, useEffect, useRef } from 'react'
import {
  AccessibilityInfo,
  Animated,
  Easing,
  I18nManager,
  Pressable,
  View,
  type ViewInstance
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { dayLabel, timeOf } from '../../../store/format'
import { authorOf, nameOf, type Room, type Thread } from '../../../store/rooms'
import { Avatar, Icon, T } from '../../../ui'
import { MessageText, endsInWords, textIsRtl } from './MessageText'
import { Quote } from './Quote'
import { LinkCard } from './LinkCard'
import { InviteCard } from './InviteCard'
import { ContactCard } from './ContactCard'
import { FilesView, Removed } from './FilesView'
import { VoicePlayer } from './VoicePlayer'
import { ClipPlayer } from './ClipPlayer'
import { ReactionRow } from './Reactions'
import { ThreadLine } from './ThreadLine'
import { TranslationBlock } from './Translation'
import { keyOf as translationKeyOf, translations } from '../lib/translate'
import { StickerArt } from './Art'
import { PollCard } from './PollCard'
import { pollOf } from '../../../lib/polls'
import { stickerOf } from '../data/stickers'
import { isKept } from '../lib/kept'
import { discard, retry } from '../lib/sends'
import { EASE, glowSteps } from '../lib/jump'
import { isCalm } from '../lib/calm'
import { tick } from './native'
import type { ViewerItem } from './Viewer'
import { statusOf } from './bubbleLook'
import { ReplyArrow, useSwipeReply } from './SwipeReply'
import { Footer, FooterGhost } from './BubbleFooter'
import * as perf from '../../../lib/perf'
import * as frames from '../../../lib/frames'

export type RowActions = {
  onLongPress: (message: any) => void
  onReply: (message: any) => void
  onOpenThread: (rootId: string) => void
  onJump: (id: string) => void
  onWho: (messageId: string, emoji: string | null) => void
  onOpenMedia: (items: ViewerItem[], at: number) => void
  onToast?: (text: string, ms?: number) => void
}

type Props = RowActions & {
  room: Room
  look: string
  message: any
  first: boolean
  last: boolean
  newestMine: boolean
  selected: boolean
  flash: number
  thread: Thread | null
  inThread?: boolean
}

export const MessageRow = memo(function MessageRow(props: Props) {
  const theme = useTheme()
  perf.count('render', 'MessageRow', 0)
  frames.count('MessageRow')
  const { room, message, first, last, newestMine, selected, flash, thread, inThread } = props
  const mine = !!message.mine
  const author = authorOf(room, message)
  const gone = !!(message.deleted || message.locked)
  const inert = gone || !!message.pending
  const secure = !!room.secure
  const longPress = () => {
    if (inert) return
    tick()
    props.onLongPress(message)
  }
  const { shift, swipe, replyable } = useSwipeReply({
    room,
    message,
    inert,
    onReply: props.onReply
  })

  const edited =
    !gone && message.edited && Number.isFinite(message.edited.at) ? message.edited : null
  const editedWhen = edited
    ? t('Edited {day}, {time}', { day: dayLabel(edited.at), time: timeOf(edited.at) })
    : ''
  const kept = translations.use(
    gone || message.pending ? null : translationKeyOf(room.id, message.id)
  )
  const translation = kept && kept.base === message.text ? kept : null

  const sticker = !gone && message.sticker && stickerOf(message.sticker) ? message.sticker : null
  const files = !gone && Array.isArray(message.files) && message.files.length > 0
  const voice = !gone && message.voice
  const clip = !gone && message.clip && !message.voice
  const poll = !gone && !message.pending ? pollOf(message) : null
  const status = message.pending
    ? message.failed
      ? { label: t("Couldn't send"), icon: 'warn', seen: false }
      : { label: t('Sending…'), icon: 'clock', seen: false }
    : mine && !gone && isKept(message.id)
      ? { label: t('Sending…'), icon: 'clock', seen: false }
      : mine && newestMine
        ? statusOf(room, message)
        : null
  const glow = useRef(new Animated.Value(0)).current
  const bubbleRef = useRef<ViewInstance>(null)
  const hushed = useRef(0)
  if (selected && flash) hushed.current = flash
  const glowing = !!flash && !selected && hushed.current !== flash
  useEffect(() => {
    if (!flash) return
    const { from, steps } = glowSteps(isCalm())
    glow.stopAnimation()
    glow.setValue(from)
    Animated.sequence(
      steps.map((step, i) =>
        step.to === (i === 0 ? from : steps[i - 1].to)
          ? Animated.delay(step.ms)
          : Animated.timing(glow, {
              toValue: step.to,
              duration: step.ms,
              easing: Easing.bezier(...EASE),
              useNativeDriver: true
            })
      )
    ).start()
    AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => {
        if (!on || !bubbleRef.current) return
        AccessibilityInfo.sendAccessibilityEvent(bubbleRef.current, 'focus')
      })
      .catch(() => {})
  }, [flash, glow])
  const pinned = room.pins.some((pin) => pin.id === message.id)
  const name = author.name || author.tag
  const onMine = mine && !gone && !sticker
  const unverified = !mine && message.verified === false && !message.legacy && !message.deleted

  const foot = {
    at: message.at,
    pinned,
    unverified,
    edited: !!edited,
    status,
    pending: !!message.pending,
    onMine,
    onEdited: () => props.onToast?.(editedWhen, 2000),
    onLongPress: longPress
  }
  const footer = <Footer {...foot} />

  let body
  if (gone) {
    body = (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name={message.deleted ? 'trash' : 'lock'} size={14} color={theme.text4} />
        <T size={14} color={theme.text4} style={{ fontStyle: 'italic' }}>
          {message.deleted ? t('Message deleted') : t('Waiting for this message…')}
        </T>
        <T size={11} color={theme.text4} style={{ marginStart: 6 }}>
          {timeOf(message.at)}
        </T>
      </View>
    )
  } else if (poll) {
    body = <PollCard room={room} message={message} mine={mine} onLongPress={longPress} />
  } else if (sticker) {
    body = (
      <View accessible accessibilityLabel={'Sticker: ' + message.text}>
        <StickerArt id={sticker} size={120} />
      </View>
    )
  } else if ((voice || clip) && message.removedHere) {
    body = <Removed roomId={room.id} message={message} mine={mine} />
  } else if (voice) {
    body = (
      <VoicePlayer
        roomId={room.id}
        message={message}
        mine={mine}
        author={nameOf(room, message.from)}
        onLongPress={longPress}
      />
    )
  } else if (clip) {
    body = (
      <ClipPlayer
        roomId={room.id}
        message={message}
        mine={mine}
        author={nameOf(room, message.from)}
        onLongPress={longPress}
      />
    )
  } else if (files) {
    body = (
      <View style={{ gap: 6 }}>
        <FilesView
          roomId={room.id}
          message={message}
          mine={mine}
          author={nameOf(room, message.from)}
          onOpen={props.onOpenMedia}
          onLongPress={longPress}
        />
        {message.text ? (
          <View style={{ paddingHorizontal: 6 }}>
            <MessageText
              message={message}
              mine={mine}
              links={!secure}
              copy={!secure}
              onLongPress={longPress}
            />
          </View>
        ) : null}
      </View>
    )
  } else {
    body = null
  }

  const quote =
    !gone && message.reply && !(inThread && message.reply === message.thread) ? (
      <Quote
        room={room}
        message={message}
        mine={mine && !sticker}
        onJump={props.onJump}
        onLongPress={longPress}
      />
    ) : null
  const card =
    !gone && !sticker && message.preview ? (
      <LinkCard preview={message.preview} mine={mine} open={!secure} onLongPress={longPress} />
    ) : null
  const invite =
    !gone && message.invite ? (
      <InviteCard card={message.invite} mine={mine} onLongPress={longPress} />
    ) : !gone && typeof message.contact === 'string' ? (
      <ContactCard
        personKey={message.contact}
        link={typeof message.contactLink === 'string' ? message.contactLink : null}
        mine={mine}
        onLongPress={longPress}
      />
    ) : null

  const translated = translation ? (
    <View style={files || clip ? { paddingHorizontal: 6 } : undefined}>
      <TranslationBlock
        room={room}
        message={message}
        mine={mine}
        translation={translation}
        onLongPress={longPress}
      />
    </View>
  ) : null

  const inline = body === null && !card && !invite && !translated && endsInWords(message.text)
  if (body === null) {
    const words = (
      <MessageText
        message={message}
        mine={mine}
        links={!secure}
        copy={!secure}
        onLongPress={longPress}
        trailer={inline ? <FooterGhost {...foot} /> : undefined}
      />
    )
    body = inline ? (
      <View>
        {words}
        <View
          style={{
            position: 'absolute',
            bottom: 0,
            [textIsRtl(message.text) === I18nManager.isRTL ? 'end' : 'start']: 0,
            height: 22,
            justifyContent: 'center'
          }}
        >
          {footer}
        </View>
      </View>
    ) : (
      words
    )
  }

  const mention = !mine && !gone && message.mentionsMe
  const padded = files || clip ? 5 : undefined
  const shape = {
    borderRadius: 18,
    ...(mine ? { borderBottomEndRadius: 6 } : { borderBottomStartRadius: 6 })
  }
  const inside = (
    <>
      {quote ? (
        <View style={padded ? { padding: 4, paddingBottom: 0 } : undefined}>{quote}</View>
      ) : null}
      {body}
      {card}
      {invite}
      {translated}
      {gone || inline ? null : (
        <View
          style={[
            { alignSelf: 'flex-end', marginTop: 3 },
            padded ? { paddingHorizontal: 6, paddingBottom: 2 } : null
          ]}
        >
          {footer}
        </View>
      )}
    </>
  )
  const bubbleStyle = gone
    ? {
        ...shape,
        paddingVertical: 9,
        paddingHorizontal: 13,
        borderWidth: 1,
        borderStyle: 'dashed' as const,
        borderColor: theme.borderMuted
      }
    : sticker
      ? { paddingVertical: 2 }
      : {
          ...shape,
          paddingVertical: padded ?? 9,
          paddingHorizontal: padded ?? 13,
          ...(mine
            ? theme.isDark
              ? {}
              : { backgroundColor: theme.accent }
            : {
                backgroundColor: mention ? mentionBg(theme) : theme.surface,
                borderWidth: 1,
                borderColor: mention ? theme.accentBorder : theme.border,
                ...(mention ? { borderStartWidth: 3, borderStartColor: theme.accent } : null)
              })
        }

  const label = [
    mine ? t('You') : name,
    message.deleted
      ? t('Message deleted')
      : poll
        ? t('Poll: {question}', { question: poll.question })
        : message.sticker
          ? 'Sticker: ' + message.text
          : voice
            ? t('Voice message')
            : clip
              ? t('Video message')
              : typeof message.text === 'string'
                ? message.text
                : '',
    timeOf(message.at),
    editedWhen,
    status?.label
  ]
    .filter(Boolean)
    .join(', ')

  const bubble = (
    <Pressable
      ref={bubbleRef}
      accessible={!poll}
      accessibilityLabel={label}
      accessibilityHint={gone ? undefined : t('Message actions')}
      accessibilityActions={
        gone
          ? undefined
          : [
              { name: 'longpress', label: t('Message actions') },
              ...(replyable() ? [{ name: 'reply', label: t('Reply') }] : [])
            ]
      }
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'reply') {
          if (replyable()) props.onReply(message)
        } else longPress()
      }}
      onLongPress={longPress}
      delayLongPress={350}
      style={{
        flexShrink: 1,
        flexGrow: poll ? 1 : 0,
        maxWidth: '100%',
        opacity: message.pending && !message.failed ? 0.75 : 1
      }}
    >
      {mine && !gone && !sticker && theme.isDark ? (
        <LinearGradient
          colors={[theme.accentLight, theme.accent]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[bubbleStyle, { overflow: 'hidden' }]}
        >
          {inside}
        </LinearGradient>
      ) : (
        <View style={[bubbleStyle, { overflow: 'hidden' }]}>{inside}</View>
      )}
      {/* a ring over the bubble: a border on the bubble itself stayed undrawn on Android */}
      {selected ? (
        <View
          pointerEvents='none'
          style={{
            ...(sticker ? { borderRadius: 18 } : shape),
            position: 'absolute',
            top: 0,
            bottom: 0,
            start: 0,
            end: 0,
            borderWidth: 2,
            borderColor: theme.accent
          }}
        />
      ) : null}
      {glowing ? (
        <Animated.View
          pointerEvents='none'
          style={{
            borderRadius: 21,
            ...(sticker
              ? null
              : mine
                ? { borderBottomEndRadius: 9 }
                : { borderBottomStartRadius: 9 }),
            position: 'absolute',
            top: -3,
            bottom: -3,
            start: -3,
            end: -3,
            borderWidth: 3,
            borderColor: `rgba(${theme.accentRgb},0.55)`,
            opacity: glow
          }}
        />
      ) : null}
    </Pressable>
  )

  return (
    <View {...swipe.panHandlers} style={{ alignSelf: 'stretch' }}>
      {glowing ? (
        <Animated.View
          pointerEvents='none'
          accessibilityElementsHidden
          importantForAccessibility='no-hide-descendants'
          style={{
            position: 'absolute',
            top: -3,
            bottom: -3,
            start: -6,
            end: -6,
            borderRadius: 14,
            backgroundColor: `rgba(${theme.accentRgb},${theme.isDark ? 0.12 : 0.08})`,
            opacity: glow
          }}
        />
      ) : null}
      <Animated.View
        style={{
          transform: [{ translateX: shift }],
          alignSelf: mine ? 'flex-end' : 'flex-start',
          maxWidth: '86%',
          width: poll ? '86%' : undefined,
          marginTop: first ? 6 : 0
        }}
      >
        <ReplyArrow shift={shift} />
        {!mine && first ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'baseline',
              gap: 6,
              marginStart: 42,
              marginBottom: 3
            }}
          >
            <T size={12.5} weight={700} color={theme.lookText[(((author.look ?? 0) % 5) + 5) % 5]}>
              {author.name || t('Unnamed')}
            </T>
          </View>
        ) : null}
        <View
          style={{ flexDirection: mine ? 'row-reverse' : 'row', alignItems: 'flex-end', gap: 8 }}
        >
          {mine ? null : last ? (
            <Avatar name={name} look={author.look} photo={author.photo} size={30} />
          ) : (
            <View style={{ width: 30 }} />
          )}
          {bubble}
        </View>
        <View style={{ marginStart: mine ? 0 : 38 }}>
          {gone ? null : (
            <ReactionRow
              room={room}
              message={message}
              mine={mine}
              onWho={(emoji) => props.onWho(message.id, emoji)}
            />
          )}
          {thread && !inThread ? (
            <ThreadLine
              room={room}
              rootId={message.id}
              thread={thread}
              mine={mine}
              onOpen={() => props.onOpenThread(message.id)}
            />
          ) : null}
          {message.pending && message.failed && message.item ? (
            <View
              style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 24, paddingTop: 4 }}
            >
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={t('Retry') + ': ' + message.text}
                hitSlop={10}
                onPress={() => retry(message.item)}
              >
                <T size={12} weight={700} color={theme.accent}>
                  {t('Retry')}
                </T>
              </Pressable>
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={t('Remove') + ': ' + message.text}
                hitSlop={10}
                onPress={() => discard(message.item)}
              >
                <T size={12} weight={700} color={theme.text3}>
                  {t('Remove')}
                </T>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Animated.View>
    </View>
  )
})

function mentionBg(theme: { isDark: boolean }) {
  return theme.isDark ? '#2b2440' : '#f0ebfb'
}
