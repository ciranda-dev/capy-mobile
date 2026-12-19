// One message of the list (the desktop's messages.js group and bubble, laid out as the design's
// mobile.css .m / .b): the author's name over the first bubble of a group (in their look's colour,
// with their #tag), their face beside its last one, the bubble (theirs on the surface, yours in the
// lavender gradient, the solid accent on light), the time and, under your newest message, its ticks
// inside it (one sent, two delivered, two in the accent seen; the word only for a screen reader);
// reactions and the thread line under it. A long press opens the actions sheet (B4); a swipe
// toward the middle replies (0.0.4 item 1: anywhere on the row, the reply arrow showing as it
// goes, a tick at the line). What a bubble holds: a reply's quote, a
// sticker's art, a voice or video message's player, photos and files, the text (mentions, links,
// code, Capy emoji) and a link's card; a deleted message says so, with its time and nothing else.
// 1.0.21: an edited message says "Edited" before its time (a tap shows when, as a tooltip would),
// and a message translated on this phone has its translation under the text (parts/Translation).
// A poll (1.0.21) is its card (PollCard), the bubble as wide as the list lets it, so the bars read.
/* global __DEV__ */
import { memo, useEffect, useMemo, useRef, type ReactNode } from 'react'
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Easing,
  I18nManager,
  PanResponder,
  Platform,
  Pressable,
  Text,
  View
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { useTheme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { t } from '../../../i18n'
import { dayLabel, timeOf } from '../../../store/format'
import * as settings from '../../../store/settings'
import { authorOf, nameOf, presentMembers, type Room, type Thread } from '../../../store/rooms'
import { Avatar, Icon, T } from '../../../ui'
import { MessageText, endsInWords, textIsRtl } from './MessageText'
import { Quote } from './Quote'
import { LinkCard } from './LinkCard'
import { InviteCard } from './InviteCard'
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
import { swiping } from '../lib/compose'
import { SWIPE, armedAt, followOf, horizontal, startsSwipe } from '../lib/swipe'
import { devRow } from '../lib/dev'
import { EASE, glowSteps } from '../lib/jump'
import { isCalm } from '../lib/calm'
import { tick } from './native'
import type { ViewerItem } from './Viewer'
import * as perf from '../../../lib/perf'
import * as frames from '../../../lib/frames'

export type RowActions = {
  onLongPress: (message: any) => void
  onReply: (message: any) => void
  onOpenThread: (rootId: string) => void
  onJump: (id: string) => void
  onWho: (messageId: string, emoji: string | null) => void
  onOpenMedia: (items: ViewerItem[], at: number) => void
  onToast?: (text: string, ms?: number) => void // a short line over the composer
}

type Props = RowActions & {
  room: Room
  look: string // what the bubble shows of the room (lookOf): the row redraws when it changes
  message: any
  first: boolean // starts a group: the name over it
  last: boolean // ends a group: the face beside it
  newestMine: boolean // your newest message: whether others have it and read it
  selected: boolean // the actions sheet is open on it
  flash: number // just jumped to: its glow's count (0 none), so a second jump to it glows again
  thread: Thread | null
  inThread?: boolean
}

// Under your newest message: who read it, or who has it (10.6), or that it was sent. Only that it's
// there and how many have it in a group: not who, and never when
export function statusOf(room: Room, message: any) {
  if (message.deleted) return null
  const readers =
    settings.get('readReceipts') === false
      ? []
      : Object.entries(room.receipts || {}).filter(
          ([key, until]) => until >= message.id && room.members.get(key)?.me !== true
        )
  if (readers.length > 0) {
    const names = readers.map(([key]) => nameOf(room, key))
    const label =
      room.members.size > 2
        ? names.length === 1
          ? t('Seen by {names}', { names: names[0] })
          : t('Seen by {count}', { count: names.length })
        : t('Seen')
    return { label, icon: 'check2', seen: true }
  }
  const others = presentMembers(room).filter(
    (member) => !member.me && !member.banned && !member.blocked
  )
  const holders = others.filter((member) => (room.delivered?.[member.key] || '') >= message.id)
  if (holders.length === 0) return { label: t('Sent'), icon: 'check', seen: false }
  const label =
    others.length > 1 && holders.length < others.length
      ? t('Delivered to {count} of {total}', { count: holders.length, total: others.length })
      : t('Delivered')
  return { label, icon: 'check2', seen: false }
}

// What a bubble shows of the room beyond its message: its author, the quote of what it answers,
// whether it's pinned, its reactions and, on your newest message, its status. The room is mutable
// and changes with every receipt, presence and message: a row that redrew with each held the
// JavaScript thread 190-250 ms a message arriving on the iOS simulator (206 bubbles redrawn), and
// the list jumped. Now a row redraws only when this, or the message itself, changed (0.0.3 item 12)
export function lookOf(
  room: Room,
  message: any,
  newestMine: boolean,
  byId?: Map<string, any> // the room's messages by id, when the caller has them
) {
  const author = authorOf(room, message)
  const photo = typeof author.photo === 'string' ? author.photo : ''
  const parts = [
    author.name ?? '',
    author.tag ?? '',
    author.look ?? '',
    photo.length + photo.slice(-16),
    room.pins.some((pin) => pin.id === message.id) ? 'p' : '',
    JSON.stringify(room.reactions?.[message.id] ?? null)
  ]
  if (message.reply) {
    const original = byId
      ? byId.get(message.reply)
      : (room.history.find((item) => item.id === message.reply) as any)
    parts.push(
      original
        ? [original.text, original.deleted, original.locked, nameOf(room, original.from)].join(
            '\u0001'
          )
        : ''
    )
  }
  if (message.mine && isKept(message.id)) parts.push('kept')
  else if (newestMine && message.mine) {
    const status = statusOf(room, message)
    parts.push(status ? status.label + status.icon : '')
  }
  return parts.join('\u0002')
}

export const MessageRow = memo(function MessageRow(props: Props) {
  const theme = useTheme()
  perf.count('render', 'MessageRow', 0)
  frames.count('MessageRow')
  const { room, message, first, last, newestMine, selected, flash, thread, inThread } = props
  const mine = !!message.mine
  const author = authorOf(room, message)
  const gone = !!(message.deleted || message.locked)
  // a send still on its way has no id the room knows yet: nothing to act on
  const inert = gone || !!message.pending
  const secure = !!room.secure
  const longPress = () => {
    if (inert) return
    tick()
    props.onLongPress(message)
  }

  // Swipe to reply (0.0.4 item 1): anywhere on the row, toward the middle of the screen (right for
  // theirs and yours alike, mirrored in right to left), clearly sideways and not from the edge where
  // the system's back gesture starts; the bubble follows the finger, the reply arrow fading in
  // behind it, a tick at the line, and letting go past it replies (the Replying-to bar, the
  // keyboard up). Short of it, it springs back and does nothing. Not on a deleted message or a send
  // still on its way, nor where you can't post (removed, muted, a room not open here); a voice
  // message's waveform keeps its own drag (lib/swipe.ts horizontal). The list holds still meanwhile
  const shift = useRef(new Animated.Value(0)).current
  const armed = useRef(false)
  const latest = useRef({ onReply: props.onReply, message, inert })
  latest.current = { onReply: props.onReply, message, inert }
  const replyable = () =>
    !latest.current.inert &&
    !room.banned &&
    !room.chatMuted &&
    !room.syncing &&
    !room.refused &&
    !room.waiting
  const gesture = useMemo(() => {
    const rtl = I18nManager.isRTL
    const settle = () => {
      armed.current = false
      swiping.set(false)
      Animated.spring(shift, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start()
    }
    return {
      grant() {
        armed.current = false
        swiping.set(true)
      },
      move(dx: number) {
        const follow = followOf(dx, rtl)
        shift.setValue(follow)
        const now = armedAt(follow)
        if (now && !armed.current) tick()
        armed.current = now
      },
      release() {
        const reply = armed.current
        settle()
        if (reply) latest.current.onReply(latest.current.message)
      },
      settle
    }
  }, [shift])
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          replyable() &&
          !horizontal.taken() &&
          startsSwipe({
            dx: g.dx,
            dy: g.dy,
            moveX: g.moveX,
            width: Dimensions.get('window').width,
            rtl: I18nManager.isRTL,
            android: Platform.OS === 'android'
          }),
        onPanResponderGrant: gesture.grant,
        onPanResponderMove: (_, g) => gesture.move(g.dx),
        onPanResponderRelease: gesture.release,
        onPanResponderTerminate: gesture.settle,
        onPanResponderTerminationRequest: () => false
      }),
    // room is the open room's own (mutable) object: replyable() reads it as it is now
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gesture, room]
  )
  // dev builds only: a dev link swipes this row as a finger would (lib/dev.ts devSwipe), since a
  // simulator can't be dragged from a script
  useEffect(() => {
    if (!__DEV__ || inert) return
    return devRow(message.id, (dx, release) => {
      if (!replyable()) return
      gesture.grant()
      gesture.move(dx)
      if (release) gesture.release()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message.id, inert, gesture])

  // the arrow behind the bubble: how far the finger pulled it, toward the middle
  const pull = useMemo(() => (I18nManager.isRTL ? Animated.multiply(shift, -1) : shift), [shift])

  // 1.0.21: edited, and when last (the worker's view says it: its newest edit's time and number)
  const edited =
    !gone && message.edited && Number.isFinite(message.edited.at) ? message.edited : null
  const editedWhen = edited
    ? t('Edited {day}, {time}', { day: dayLabel(edited.at), time: timeOf(edited.at) })
    : ''
  // 1.0.21: its translation made on this phone, while it is of the text the message has now
  const kept = translations.use(
    gone || message.pending ? null : translationKeyOf(room.id, message.id)
  )
  const translation = kept && kept.base === message.text ? kept : null

  const sticker = !gone && message.sticker && stickerOf(message.sticker) ? message.sticker : null
  const files = !gone && Array.isArray(message.files) && message.files.length > 0
  const voice = !gone && message.voice
  const clip = !gone && message.clip && !message.voice
  const poll = !gone && !message.pending ? pollOf(message) : null
  // a text still on its way to the worker (lib/sends.ts) says so, as the design's G2 does; so do a
  // recording or files of yours until a blind peer holds them (0.0.4 item 9, lib/kept.ts)
  const status = message.pending
    ? message.failed
      ? { label: t("Couldn't send"), icon: 'warn', seen: false }
      : { label: t('Sending…'), icon: 'clock', seen: false }
    : mine && !gone && isKept(message.id)
      ? { label: t('Sending…'), icon: 'clock', seen: false }
      : mine && newestMine
        ? statusOf(room, message)
        : null
  // The glow of a message jumped to (lib/jump.ts GLOW): a ring around the bubble, as the desktop's
  // flash, and a wash the row's width, as chat apps light it; in, held, out, on the native thread.
  // Not while the actions sheet is open on it (its own ring), and not again once the sheet closes
  const glow = useRef(new Animated.Value(0)).current
  const bubbleRef = useRef<View>(null)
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
    // a screen reader goes to it, and reads it as it reads any message
    AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => {
        if (!on || !bubbleRef.current) return
        AccessibilityInfo.sendAccessibilityEvent(bubbleRef.current, 'focus')
      })
      .catch(() => {})
  }, [flash, glow])
  const pinned = room.pins.some((pin) => pin.id === message.id)
  const name = author.name || author.tag
  const onMine = mine && !gone && !sticker // on your own bubble: its ink, not the text's
  const unverified = !mine && message.verified === false && !message.legacy && !message.deleted

  // The footer (the desktop's .bubble__time, 0.0.3 item 8): the time and, under your newest
  // message, its ticks, one compact group with a fixed small gap between its parts, in the bubble's
  // quiet ink. 0.0.4 item 8: only the marks, as WhatsApp has them (one tick sent, two delivered,
  // two in the accent seen: on your own bubble, which is the accent, the other theme's, tickSeen);
  // the word (Sent, Delivered, Seen) is the bubble's accessibility label, read with it. On its way
  // or failed, a send still says so in words (the design's G2). It takes the width of its own
  // parts, never a reserved one, so the bubble's width follows the text and the footer only sets
  // its least width.
  // When the text ends in words the footer runs on after the last word, on that line when it fits
  // (the desktop's, inline) and in the bubble's end corner when the text wraps: the words carry a
  // transparent twin of it (`ghost`, the same parts at the same sizes) that reserves its room in
  // the text's flow, and the footer itself is drawn over that room, at the end. Anything else
  // (a card, files, a player, a sticker) has it on a line of its own under the body, aligned to
  // the end with the body's padding.
  const footerInk = onMine ? theme.onAccent : theme.text3
  const FOOTER_GAP = 4
  // the twin's ink: alpha 1/255, not 'transparent', which React Native's Android renderer reads as
  // no color at all (its UndefinedColor is 0), so the twin took the words' ink and the time and
  // Sent were drawn twice, a few pixels apart
  const GHOST_INK = 'rgba(0, 0, 0, 0.004)'
  const footerParts = (ghost: boolean) => {
    const paint = ghost ? GHOST_INK : footerInk
    const parts: ReactNode[] = []
    if (pinned) {
      parts.push(
        ghost ? (
          <View key='pin' style={{ width: 13, height: 1 }} />
        ) : (
          <View key='pin' accessible accessibilityLabel={t('Pinned')}>
            <Icon name='pin' size={13} color={onMine ? theme.onAccent : theme.accent} />
          </View>
        )
      )
    }
    if (unverified) {
      parts.push(
        ghost ? (
          <View key='warn' style={{ width: 12, height: 1 }} />
        ) : (
          <View key='warn' accessible accessibilityLabel={t('Unverified')}>
            <Icon name='warn' size={12} color={theme.warning} />
          </View>
        )
      )
    }
    if (edited) {
      // the design's footer: "Edited" before the time; a tap says when, for 2 s (the phone's
      // tooltip); a screen reader hears it in the bubble's label
      parts.push(
        <Text
          key='edited'
          onPress={ghost ? undefined : () => props.onToast?.(editedWhen, 2000)}
          onLongPress={ghost ? undefined : longPress}
          suppressHighlighting
          style={{ fontFamily: fonts[500], fontSize: 11, lineHeight: 14, color: paint }}
        >
          {t('Edited')}
        </Text>
      )
    }
    parts.push(
      <Text
        key='time'
        style={{ fontFamily: fonts[500], fontSize: 11, lineHeight: 14, color: paint }}
      >
        {timeOf(message.at)}
      </Text>
    )
    if (status) {
      parts.push(
        ghost ? (
          <View key='tick' style={{ width: 13, height: 1 }} />
        ) : (
          <Icon
            key='tick'
            name={status.icon}
            size={13}
            color={status.seen ? (onMine ? theme.tickSeen : theme.accent) : footerInk}
          />
        )
      )
      if (message.pending) {
        parts.push(
          <Text
            key='word'
            style={{ fontFamily: fonts[500], fontSize: 11, lineHeight: 14, color: paint }}
          >
            {status.label}
          </Text>
        )
      }
    }
    return parts
  }
  // the footer drawn: a row, its parts FOOTER_GAP apart
  const footer = (
    <View
      // only "Edited" takes a tap: everything else of the footer lets the bubble have it
      pointerEvents={edited ? 'box-none' : 'none'}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: FOOTER_GAP,
        opacity: onMine ? 0.82 : 1
      }}
    >
      {footerParts(false)}
    </View>
  )
  // its transparent twin inside the text: an 8 dp breath after the last word, then the same parts
  // with FOOTER_GAP between them (inline views of the icons' widths, texts at the same size)
  const ghost = (
    <Text accessibilityElementsHidden importantForAccessibility='no-hide-descendants'>
      <View style={{ width: 8, height: 1 }} />
      {footerParts(true).map((part, i) =>
        i === 0 ? part : [<View key={'gap' + i} style={{ width: FOOTER_GAP, height: 1 }} />, part]
      )}
    </Text>
  )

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
    // freed up on this device (9.9): no player, which would fetch it, until Download again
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
    body = null // the words, laid out below with the footer in their flow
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
    ) : null

  // what this phone translated, under the text (and its files or card), before the time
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

  // the footer runs on after the words when they end the bubble (no card or translation after them)
  const inline = body === null && !card && !invite && !translated && endsInWords(message.text)
  if (body === null) {
    const words = (
      <MessageText
        message={message}
        mine={mine}
        links={!secure}
        copy={!secure}
        onLongPress={longPress}
        trailer={inline ? ghost : undefined}
      />
    )
    body = inline ? (
      <View>
        {words}
        <View
          // on the side the words end on: their own direction's, whatever the window's (a
          // logical side, since left and right are swapped in a right-to-left window)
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
      // a poll's options are buttons of their own: its card reads it (PollCard)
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
      {/* The ring of the message the sheet is open on, drawn over the bubble: a border put on and
          taken off the bubble itself left it undrawn on Android until the room opened again (0.0.3,
          item 16) */}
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
            // the bubble's shape, 3 dp out (a sticker's all round)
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
    // the whole row's width takes the swipe, so a short bubble is as easy to swipe as a long one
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
        {/* the reply arrow, behind the bubble's start: it fades in as the bubble is pulled, and
          fills with the accent at the line where letting go replies */}
        <Animated.View
          pointerEvents='none'
          accessibilityElementsHidden
          importantForAccessibility='no-hide-descendants'
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            start: -ARROW - 10,
            width: ARROW,
            justifyContent: 'center',
            opacity: pull.interpolate({
              inputRange: [0, SWIPE * 0.35, SWIPE],
              outputRange: [0, 0.15, 1],
              extrapolate: 'clamp'
            }),
            transform: [
              {
                scale: pull.interpolate({
                  inputRange: [0, SWIPE],
                  outputRange: [0.6, 1],
                  extrapolate: 'clamp'
                })
              }
            ]
          }}
        >
          <View
            style={{
              width: ARROW,
              height: ARROW,
              borderRadius: ARROW / 2,
              backgroundColor: theme.surface2,
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Icon name='reply' size={17} color={theme.text2} />
            <Animated.View
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                start: 0,
                end: 0,
                borderRadius: ARROW / 2,
                backgroundColor: theme.accent,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pull.interpolate({
                  inputRange: [SWIPE - 1, SWIPE],
                  outputRange: [0, 1],
                  extrapolate: 'clamp'
                })
              }}
            >
              <Icon name='reply' size={17} color={theme.onAccent} />
            </Animated.View>
          </View>
        </Animated.View>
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
            {/* no #tag after the name: the desktop's test release hides it (css/simple.css) */}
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
        </View>
      </Animated.View>
    </View>
  )
})

const ARROW = 32 // the reply arrow's circle

function mentionBg(theme: { isDark: boolean }) {
  // color-mix(in oklab, var(--accent) 12%, var(--surface-raised)), worked out for each theme
  return theme.isDark ? '#2b2440' : '#f0ebfb'
}
