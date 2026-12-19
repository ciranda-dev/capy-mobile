// B4, what a long press on a message opens (the desktop's hover toolbar and its More menu, messages.js
// menuItems): the quick reactions on top (+ for any emoji or Capy), then Reply, Reply in thread
// (with how many replies it has), Pin, Copy text, Copy image, Reactions (who reacted), Make a task,
// Free up space on this device, the link card's Remove or Hide, Report (0.0.4: someone else's message,
// to the room's owner and admins) and Delete for everyone, each only where it applies. Since 1.0.21,
// Edit after Reply on your own message (shown off, saying why, once it was edited as often as one
// may be), Translate after Copy text (Hide translation and Translate to… while one shows), and a
// poll copies its question and options, and has Close poll for its author, the owner and admins. A
// secure room has no copy, no task, no files, no reports and no translation (6.3). The design's sheet:
// mobile.css .sheet, .emoji-row, .cell. It stays until it's gone from the screen, then tells the
// screen (onClose) and runs the row picked, so what the row opens (a confirm, a sheet, a thread)
// never meets this one still sliding away (src/ui/present.ts)
import { useRef, useState } from 'react'
import { Modal, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useNavigation } from '@react-navigation/native'
import * as Clipboard from 'expo-clipboard'
import { File, Paths } from 'expo-file-system'
import * as bus from '../../../worker/bus'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { getMe } from '../../../store/me'
import { myRole, threadsOf, type Room } from '../../../store/rooms'
import { Icon, MenuCancel, MenuRows, confirm, usePresentation } from '../../../ui'
import { toggleReaction, reactionsOf, EmojiOf } from './Reactions'
import { Picker } from './Picker'
import { PHOTO } from '../lib/words'
import { shown } from '../lib/files'
import { codeParts } from '../lib/code'
import { capyAsText } from '../data/capy'
import { mayReportMessage } from '../../rooms/lib/reportRules'
import { COUNT } from '../../../lib/limits'
import { MAX_EDITED_LINE, editOffer } from '../lib/editRules'
import { translatable } from '../lib/translateRules'
import { hide as hideTranslation, picking, translate, translationOf } from '../lib/translate'
import * as ai from '../../../ai'
import { pollOf, pollText } from '../../../lib/polls'
import * as ballots from '../../../store/ballots'
import { askClosePoll } from './PollCard'

const QUICK = ['👍', '❤️', '😂', '🎉', '👀', '🙏'] // the design's row
const TITLE_MAX = 300 // a task's title, as the worker takes it (tasks.js)

type Props = {
  room: Room
  message: any | null
  inThread?: boolean
  onClose: () => void
  onReply: (message: any) => void
  onEdit?: (message: any) => void // 1.0.21: the composer of this list edits it
  onOpenThread: (rootId: string) => void
  onWho: (messageId: string, emoji: string | null) => void
  onToast: (text: string) => void
}

// A message's own text, one line, as a task's title
function titleOf(message: any) {
  const text = codeParts(typeof message.text === 'string' ? message.text : '')
    .map((part) => (part.type === 'text' ? capyAsText(part.text) : part.text))
    .join('')
  return text
    .replace(/[\s\u0000-\u001f\u007f]+/g, ' ')
    .trim()
    .slice(0, TITLE_MAX)
}

export function ActionsSheet(props: Props) {
  const { room, message, inThread = false } = props
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const [more, setMore] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const queued = useRef<(() => void) | null>(null)
  const shownSheet = usePresentation(!!message && !leaving, () => {
    const run = queued.current
    queued.current = null
    props.onClose()
    run?.()
  })
  if (!message) return null
  const close = () => setLeaving(true)
  const after = (run: () => void) => {
    queued.current = run
    close()
  }
  const secure = !!room.secure
  const role = myRole(room)
  const runs = message.mine || role !== 'member'
  const reactions = reactionsOf(room, message.id)
  const mine = new Set(
    reactions.filter((reaction) => reaction.mine).map((reaction) => reaction.emoji)
  )
  const replies = threadsOf(room).get(message.thread || message.id)?.replies.length || 0
  const pinned = room.pins.some((pin) => pin.id === message.id)
  const photo = Array.isArray(message.files)
    ? message.files.findIndex((file: any) => PHOTO.test(file?.type || ''))
    : -1
  const filesHere = !secure && !message.removedHere && (message.files?.length > 0 || !!message.clip)
  const poll = secure ? null : pollOf(message)
  const pollNow = poll ? ballots.pollState(room.id, message.id) : null
  const title = poll ? poll.question.slice(0, TITLE_MAX) : titleOf(message)

  const react = (emoji: string) => {
    if (leaving) return
    toggleReaction(room, message.id, emoji)
    close()
  }

  const rows: {
    icon: string
    title: string
    sub?: string
    danger?: boolean
    disabled?: boolean
    run: () => void
  }[] = []
  rows.push({ icon: 'reply', title: t('Reply'), run: () => props.onReply(message) })
  // 1.0.21: only its author edits it (owners and admins delete, never rewrite); the worker and every
  // device's apply decide again
  const edit = props.onEdit ? editOffer(room, message, COUNT.editsPerMessage) : null
  if (edit) {
    rows.push({
      icon: 'pencil',
      title: t('Edit'),
      sub: edit === 'max' ? t(MAX_EDITED_LINE) : undefined,
      disabled: edit === 'max',
      run: () => props.onEdit?.(message)
    })
  }
  if (!inThread) {
    rows.push({
      icon: 'rooms',
      title: t('Reply in thread'),
      sub:
        replies === 0
          ? undefined
          : replies === 1
            ? t('1 reply so far')
            : t('{count} replies so far', { count: replies }),
      run: () => props.onOpenThread(message.thread || message.id)
    })
    rows.push({
      icon: 'pin',
      title: pinned ? t('Unpin') : t('Pin'),
      run: () => bus.send({ type: 'pin', roomId: room.id, messageId: message.id, pinned: !pinned })
    })
  }
  if (poll) {
    rows.push({
      icon: 'copy',
      title: t('Copy text'),
      run: () =>
        Clipboard.setStringAsync(pollText(poll, pollNow)).then(() => props.onToast(t('Copied')))
    })
  } else if (!secure && typeof message.text === 'string' && message.text && !message.sticker) {
    rows.push({
      icon: 'copy',
      title: t('Copy text'),
      run: () => Clipboard.setStringAsync(message.text).then(() => props.onToast(t('Copied')))
    })
  }
  // 1.0.21: translated on this phone, shown under the text, never sent or kept
  if (translatable(room, message, ai.snapshot().available)) {
    if (translationOf(room.id, message)) {
      rows.push({
        icon: 'languages',
        title: t('Hide translation'),
        run: () => hideTranslation(room.id, message.id)
      })
      rows.push({
        icon: 'languages',
        title: t('Translate to…'),
        run: () => picking.set({ roomId: room.id, messageId: message.id, side: 'to' })
      })
    } else {
      rows.push({ icon: 'languages', title: t('Translate'), run: () => translate(room, message) })
    }
  }
  if (poll && pollNow?.mayClose && !pollNow.closed) {
    rows.push({
      icon: 'lock',
      title: t('Close poll'),
      sub: t('Nobody can vote once it’s closed'),
      run: () => askClosePoll(room.id, message.id)
    })
  }
  if (!secure && photo !== -1) {
    rows.push({
      icon: 'image',
      title: t('Copy image'),
      run: () =>
        copyImage(room.id, message, photo).then((ok) =>
          props.onToast(ok ? t('Copied') : t("Couldn't copy"))
        )
    })
  }
  if (!inThread && reactions.length > 0) {
    rows.push({ icon: 'smile', title: t('Reactions'), run: () => props.onWho(message.id, null) })
  }
  if (!secure && title) {
    rows.push({
      icon: 'sticker',
      title: t('Make a task'),
      sub: t('Becomes one of the room’s tasks'),
      run: () =>
        bus
          .request(
            { type: 'set-task', roomId: room.id, task: { title, owner: getMe()?.key || '' } },
            'task-set'
          )
          .then(
            () => props.onToast(t('Added to the room’s tasks')),
            () => props.onToast(t("Couldn't change the task. Try again."))
          )
    })
  }
  if (filesHere) {
    rows.push({
      icon: 'download',
      title: t('Free up space on this device'),
      run: async () => {
        const ok = await confirm({
          title: t('Free up space on this device?'),
          message:
            t(
              'It’s removed from this device only. The message stays in the room for everyone, and you can download it again while someone who has it is online.'
            ) +
            (message.mine
              ? '\n\n' +
                t(
                  'You sent it: people who haven’t downloaded it yet can’t get it from you while it’s removed. You can download it again later if someone in the room still has it.'
                )
              : ''),
          action: t('Free up space')
        })
        if (ok) bus.send({ type: 'remove-files', roomId: room.id, messageId: message.id })
      }
    })
  }
  if (message.preview) {
    const ids = { roomId: room.id, messageId: message.id }
    rows.push(
      runs
        ? {
            icon: 'link',
            title: t('Remove preview'),
            run: () => bus.send({ type: 'remove-preview', ...ids })
          }
        : {
            icon: 'eye-off',
            title: t('Hide preview'),
            run: () => bus.send({ type: 'hide-preview', ...ids })
          }
    )
  }
  if (mayReportMessage(room, message)) {
    rows.push({
      icon: 'alert',
      title: t('Report|abuse'),
      sub: t('Only the room’s owner and admins see it'),
      run: () =>
        navigation.navigate('rooms.Report', {
          roomId: room.id,
          key: message.from,
          messageId: message.id
        })
    })
  }
  if (runs) {
    rows.push({
      icon: 'trash',
      title: t('Delete for everyone'),
      // only a sealed message has a key of its own to destroy (9.2); an older one is hidden (P34)
      sub: message.sealed ? t('Its key is destroyed on every device') : undefined,
      danger: true,
      run: async () => {
        const notes = []
        if (!message.mine) {
          notes.push(
            role === 'owner'
              ? t('You own this room, so you can delete anyone’s message.')
              : role === 'admin'
                ? t('You’re an admin here, so you can delete anyone’s message.')
                : t('You’re a moderator here, so you can delete anyone’s message.')
          )
        }
        // 1.0.21: what a deleted poll leaves (its votes are signed records of their own)
        if (poll) {
          notes.push(
            t(
              'Deleting the poll destroys the key to its question and options on every device. Who voted and which option numbers they chose stay in the room’s history.'
            )
          )
        }
        if (!message.sealed) {
          notes.push(
            t(
              'It was sent before Capy could erase messages: it’s hidden for everyone, but its text stays in the room’s history on each device.'
            )
          )
        }
        const ok = await confirm({
          title: t('Delete this message?'),
          message: [
            t(
              'Everyone in the room sees “Message deleted” instead. Its key is thrown away, so no Capy can open it again; a copy someone saved outside Capy stays with them. This can’t be undone.'
            ),
            ...notes
          ].join('\n\n'),
          action: t('Delete for everyone'),
          destructive: true
        })
        if (ok) bus.send({ type: 'delete-message', roomId: room.id, messageId: message.id })
      }
    })
  }

  return (
    <Modal
      visible={shownSheet.visible}
      transparent
      animationType='slide'
      onRequestClose={close}
      onShow={shownSheet.onShow}
      onDismiss={shownSheet.onDismiss}
    >
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Close')}
          onPress={close}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: theme.dim
          }}
        />
        <View
          accessibilityViewIsModal
          style={{
            backgroundColor: theme.panel,
            borderTopLeftRadius: theme.android ? 28 : 22,
            borderTopRightRadius: theme.android ? 28 : 22,
            paddingTop: 8,
            paddingHorizontal: 16,
            paddingBottom: insets.bottom + 8,
            maxHeight: '88%'
          }}
        >
          <View
            style={{
              alignSelf: 'center',
              width: 36,
              height: 5,
              borderRadius: 3,
              backgroundColor: theme.borderMuted,
              marginTop: 4,
              marginBottom: 12
            }}
          />
          {more ? (
            <Picker height={360} react onPick={(emoji) => react(emoji)} />
          ) : (
            <ScrollView bounces={false}>
              <View
                accessibilityLabel={t('React')}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  paddingHorizontal: 8,
                  paddingTop: 6,
                  paddingBottom: 10
                }}
              >
                {QUICK.map((emoji) => (
                  <Pressable
                    key={emoji}
                    accessibilityRole='button'
                    accessibilityState={{ selected: mine.has(emoji) }}
                    accessibilityLabel={emoji}
                    onPress={() => react(emoji)}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: mine.has(emoji) ? theme.accentSoft : 'transparent'
                    }}
                  >
                    <EmojiOf emoji={emoji} size={26} />
                  </Pressable>
                ))}
                <Pressable
                  accessibilityRole='button'
                  accessibilityLabel={t('More emoji')}
                  onPress={() => setMore(true)}
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon name='plus' color={theme.text3} />
                </Pressable>
              </View>
              <MenuRows
                after={after}
                items={rows.map((row) => ({
                  label: row.title,
                  hint: row.sub,
                  icon: row.icon,
                  danger: row.danger,
                  disabled: row.disabled,
                  run: row.run
                }))}
              />
              <MenuCancel onPress={close} />
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  )
}

// A photo of the message onto the clipboard: the full one when this phone has it, its preview else
async function copyImage(roomId: string, message: any, index: number) {
  try {
    const state = shown.get(roomId + '/' + message.id)
    const link = state?.status?.state === 'done' ? state.links?.[index] : null
    if (link) {
      const file = await File.downloadFileAsync(
        link,
        new File(Paths.cache, 'capy-copy-' + Date.now()),
        {
          idempotent: true
        }
      )
      await Clipboard.setImageAsync(await file.base64())
      file.delete()
      return true
    }
    const preview = message.files[index]?.preview
    if (typeof preview === 'string' && preview.includes(';base64,')) {
      await Clipboard.setImageAsync(preview.slice(preview.indexOf(';base64,') + 8))
      return true
    }
  } catch {}
  return false
}
