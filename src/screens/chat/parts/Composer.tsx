import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  BackHandler,
  Keyboard,
  PixelRatio,
  Platform,
  Pressable,
  TextInput,
  View,
  type TextInputInstance
} from 'react-native'
import { useIsFocused } from '@react-navigation/native'
import * as bus from '../../../worker/bus'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import * as settings from '../../../store/settings'
import { getMe } from '../../../store/me'
import { nameOf, type Member, type Room } from '../../../store/rooms'
import { Icon } from '../../../ui'
import { sendText, saveDraft, draftOf, keepEdit } from '../lib/sends'
import { sendFiles, type Picked } from '../lib/files'
import { replying, composerKey, clearReply, editing, endEdit } from '../lib/compose'
import { editCard, saveOf } from '../lib/editRules'
import { firstLink } from '../lib/links'
import { findMessage } from './Quote'
import { candidates, mentionsIn, nameOfMember, type Picked as Mention } from '../lib/mentions'
import { useLinkPreview } from '../lib/linkpreview'
import { fit, gifsFromLibrary } from '../lib/pick'
import { keepCopy, pickedOf, type RecentGif } from '../lib/gifs'
import { GIFS } from '../lib/release'
import { Picker, type PickerTab } from './Picker'
import { TEXT, limitCount, limitLine, measure } from '../../../lib/limits'
import { useDevPress } from '../../../dev/press'
import * as perf from '../../../lib/perf'
import { useVoice } from './voice'
import { useCameraHold, type CameraHandlers } from './cameraHold'
import { ComposerField, fieldPill } from './ComposerField'
import { AttachMenu } from './AttachMenu'
import { MicButton, VoicePill, round, voicePill } from './VoiceControls'
import {
  AttachTray,
  EditStrip,
  LinkBar,
  MentionList,
  ReplyStrip,
  Tip,
  VoiceNote
} from './ComposerBars'

const MESSAGE = TEXT.message
const TYPING_EVERY = 3000
const SHEET_GONE_MS = 350

const fieldLine = () => 21 * PixelRatio.getFontScale() + (Platform.OS === 'ios' ? 24 : 20)

type Props = CameraHandlers & {
  room: Room
  thread?: string | null
  also?: boolean
  onToast: (text: string) => void
}

export function Composer({
  room,
  thread = null,
  also = false,
  onCamera,
  onCameraRelease,
  onCameraSlide,
  onCameraCancel,
  onToast
}: Props) {
  const theme = useTheme()
  perf.useUpdates('Composer')
  const key = composerKey(room.id, thread)
  const secure = !!room.secure
  const reply = replying.use(key)
  const edit = editing.use(key)
  const editRef = useRef(edit)
  editRef.current = edit
  const input = useRef<TextInputInstance>(null)
  const [text, setText] = useState(() => draftOf(room.id, thread))
  const textRef = useRef(text)
  textRef.current = text
  const [saving, setSaving] = useState(false)
  const [editError, setEditError] = useState('')
  const [caret, setCaret] = useState(0)
  const [forced, setForced] = useState<{ start: number; end: number } | undefined>(undefined)
  const [picked, setPicked] = useState<Mention[]>([])
  const [tray, setTray] = useState<Picked[]>([])
  const [notice, setNotice] = useState('')
  const [picker, setPicker] = useState<PickerTab | null>(null)
  const [menu, setMenu] = useState(false)
  const [keyboard, setKeyboard] = useState(300)
  const [tip, setTip] = useState('')
  const lastTyping = useRef(-Infinity)
  const link = useLinkPreview(room.id, text, secure || (!!edit && firstLink(text) === edit.link))
  // React Native sizes a multiline field from the text it last held: empty, it keeps its first height
  const emptyHeight = useRef<number | null>(null)
  const hadText = useRef(!!text)
  if (text) hadText.current = true
  const fieldHeight = text
    ? undefined
    : (emptyHeight.current ?? (hadText.current ? fieldLine() : undefined))

  const blocked = !!(room.syncing || room.refused || room.waiting)
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (event) => setKeyboard(event.endCoordinates.height)
    )
    return () => show.remove()
  }, [])

  // Android gives no keyboard to a field focused while a closing sheet has the focus: focus it anew
  const takeKeyboard = () => {
    input.current?.focus()
    if (Platform.OS !== 'android') return () => {}
    const timer = setTimeout(() => {
      const field = input.current
      if (!field || Keyboard.isVisible()) return
      field.blur()
      field.focus()
    }, SHEET_GONE_MS)
    return () => clearTimeout(timer)
  }
  useEffect(() => {
    if (!reply) return
    return takeKeyboard()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reply])

  const editTurn = edit?.turn ?? 0
  const wasEditing = useRef(false)
  const pickedBefore = useRef<Mention[]>([])
  useEffect(() => {
    setSaving(false)
    setEditError('')
    if (edit || wasEditing.current) link.clear()
    if (!edit) {
      if (!wasEditing.current) return
      wasEditing.current = false
      const draft = draftOf(room.id, thread)
      setText(draft)
      setPicked(pickedBefore.current)
      setCaret(draft.length)
      setForced({ start: draft.length, end: draft.length })
      return
    }
    if (!wasEditing.current) pickedBefore.current = picked
    wasEditing.current = true
    setText(edit.start)
    setPicked(edit.mentions)
    setPicker(null)
    setCaret(edit.start.length)
    setForced({ start: edit.start.length, end: edit.start.length })
    return takeKeyboard()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editTurn])

  const cancelEdit = () => {
    keepEdit(room.id, thread, null)
    endEdit(room.id, thread)
  }
  useEffect(
    () => () => {
      const open = editRef.current
      if (!open) return
      if (getMe()) {
        keepEdit(room.id, thread, { id: open.id, base: open.base, text: textRef.current })
      }
      endEdit(room.id, thread)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [room.id, thread]
  )

  const editedNow = edit ? findMessage(room, edit.id) : null
  const deletedNow = !!editedNow?.deleted
  useEffect(() => {
    if (!deletedNow) return
    saveDraft(room.id, textRef.current, thread)
    endEdit(room.id, thread)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deletedNow])

  const focused = useIsFocused()
  const editingNow = !!edit
  useEffect(() => {
    if (!editingNow || !focused) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      cancelEdit()
      return true
    })
    return () => sub.remove()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingNow, focused])

  const showTip = (words: string) => {
    setTip(words)
    setTimeout(() => setTip((now) => (now === words ? '' : now)), 3000)
  }

  const change = (value: string) => {
    perf.count('render', 'keystroke', 0)
    setText(value)
    if (editError) setEditError('')
    if (editRef.current) return
    saveDraft(room.id, value, thread)
    if (!thread && value.trim() && settings.get('typing') !== false) {
      const now = performance.now()
      if (now - lastTyping.current >= TYPING_EVERY) {
        lastTyping.current = now
        bus.send({ type: 'typing', roomId: room.id })
      }
    }
  }

  const mentionList = useMemo(() => candidates(room, text, caret), [room, room.rev, text, caret])

  const pickMention = (member: Member) => {
    if (!mentionList) return
    const token = '@' + nameOfMember(member)
    const next = text.slice(0, mentionList.start) + token + ' ' + text.slice(caret)
    setPicked((list) => [...list, { key: member.key, token }])
    change(next)
    const at = mentionList.start + token.length + 1
    setCaret(at)
    setForced({ start: at, end: at })
  }

  const extras = () => {
    const out: Record<string, unknown> = {}
    if (reply) out.reply = reply.id
    if (thread) {
      out.thread = thread
      if (also) out.also = true
    }
    return out
  }

  const clear = () => {
    setText('')
    saveDraft(room.id, '', thread)
    setPicked([])
    setTray([])
    setNotice('')
    link.clear()
    clearReply(room.id, thread)
  }

  const send = () => {
    const value = text.trim()
    if (blocked || editRef.current) return
    if (!value && tray.length === 0) return
    if (measure(text, MESSAGE).over > 0) return
    const out = extras()
    const ranges = value ? mentionsIn(value, picked) : []
    if (ranges.length > 0) out.mentions = ranges
    const preview = link.previewFor(value)
    if (preview) out.preview = preview
    if (tray.length > 0) sendFiles(room.id, tray, value, out)
    else sendText(room.id, value, out)
    clear()
  }

  const saveEdit = async () => {
    const open = editRef.current
    if (!open || saving || blocked) return
    const verdict = saveOf({
      text,
      base: open.base,
      caption: open.caption,
      over: measure(text, MESSAGE).over > 0
    })
    if (verdict === 'over' || verdict === 'empty') return
    if (verdict === 'unchanged') {
      cancelEdit()
      return
    }
    const value = text.trim()
    const out: Record<string, unknown> = {
      type: 'edit-message',
      roomId: room.id,
      messageId: open.id,
      text: value
    }
    const ranges = value ? mentionsIn(value, picked) : []
    if (ranges.length > 0) out.mentions = ranges
    const card = secure
      ? undefined
      : editCard({
          link: firstLink(value),
          oldLink: open.link,
          oldCard: open.card,
          fresh: link.previewFor(value)
        })
    if (card) out.preview = card
    setSaving(true)
    setEditError('')
    try {
      await bus.request(
        out as bus.Message,
        (answer) =>
          answer.type === 'message-edited' &&
          answer.roomId === room.id &&
          answer.messageId === open.id
      )
      if (editRef.current?.turn !== open.turn) return
      link.clear()
      cancelEdit()
    } catch (err: any) {
      if (editRef.current?.turn !== open.turn) return
      setEditError(t(String(err?.message || "Couldn't send your message. Try again.")))
    } finally {
      setSaving(false)
    }
  }

  const sendSticker = (sticker: { id: string; label: string }) => {
    if (editRef.current) return showTip(t('Finish editing first'))
    sendText(room.id, sticker.label, { ...extras(), sticker: sticker.id })
    clearReply(room.id, thread)
    setPicker(null)
  }

  const addToTray = (list: Picked[]) => {
    const picks = fit(list, tray.length)
    setTray((now) => [...now, ...picks.picked])
    setNotice(picks.problems.join(' '))
  }

  const sendGifs = (list: Picked[]) => {
    if (list.length === 0) return
    if (editRef.current) return showTip(t('Finish editing first'))
    sendFiles(room.id, list.map(keepCopy), '', extras())
    clearReply(room.id, thread)
    setPicker(null)
  }

  const openMenu = () => {
    input.current?.blur()
    Keyboard.dismiss()
    setMenu(true)
  }

  const voice = useVoice({ roomId: room.id, thread, secure, showTip, onToast })
  const { recording, review } = voice
  const holdCamera = useCameraHold({ onCamera, onCameraRelease, onCameraSlide, onCameraCancel })

  useDevPress(
    t('Record voice message'),
    !edit &&
      !secure &&
      !thread &&
      !text.trim() &&
      tray.length === 0 &&
      !recording &&
      !review &&
      !blocked
      ? () => voice.startVoice(true)
      : null
  )
  useDevPress(t('Stop recording'), recording?.locked ? () => voice.stopVoice() : null)
  useDevPress(
    t('Attach'),
    !edit && !secure && !recording && !review && !blocked ? () => openMenu() : null
  )
  useDevPress(t('Send voice message'), review ? () => voice.sendReview() : null)
  useDevPress(
    t('Send'),
    !edit && !blocked && text.trim() && measure(text, MESSAGE).over <= 0 && !recording && !review
      ? send
      : null
  )
  useDevPress(t('Save'), edit && !blocked ? () => saveEdit() : null)
  useDevPress(t('Cancel editing'), edit ? cancelEdit : null)

  const ready = text.trim().length > 0 || tray.length > 0
  const over = measure(text, MESSAGE).over > 0
  const counter = limitCount(text, MESSAGE)
  const mic = !edit && !secure && !thread && !ready
  const savable = !!edit && !blocked && !over && (edit.caption || text.trim().length > 0)
  const replyName = reply ? (reply.mine ? t('yourself') : nameOf(room, reply.from)) : ''

  return (
    <View>
      {voice.note ? <VoiceNote text={voice.note} warn={!!review?.reached} /> : null}
      {tip ? <Tip text={tip} /> : null}
      {mentionList ? <MentionList items={mentionList.items} onPick={pickMention} /> : null}
      {edit ? <EditStrip title={edit.title} error={editError} onCancel={cancelEdit} /> : null}
      {reply ? (
        <ReplyStrip name={replyName} reply={reply} onCancel={() => clearReply(room.id, thread)} />
      ) : null}
      <LinkBar link={link} />
      {!edit && (tray.length > 0 || notice) ? (
        <AttachTray
          files={tray}
          notice={notice}
          onRemove={(at) => setTray((list) => list.filter((_, i) => i !== at))}
        />
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: 8,
          paddingTop: 8,
          paddingHorizontal: 12,
          paddingBottom: 6
        }}
      >
        <View
          {...(recording || review
            ? voicePill(theme, voice)
            : { style: fieldPill(theme, { blocked, over, edit: !!edit, secure }) })}
        >
          {recording || review ? (
            <VoicePill voice={voice} />
          ) : (
            <ComposerField
              input={input}
              room={room}
              thread={thread}
              edit={edit}
              text={text}
              fieldHeight={fieldHeight}
              emptyHeight={emptyHeight}
              onChange={change}
              selection={forced}
              onCaret={(at) => {
                setCaret(at)
                if (forced) setForced(undefined)
              }}
              onFocus={() => setPicker(null)}
              limit={over ? limitLine(text, MESSAGE) : ''}
              over={over}
              counter={counter}
              blocked={blocked}
              picker={!!picker}
              onEmoji={() => {
                if (picker) {
                  setPicker(null)
                  input.current?.focus()
                } else {
                  Keyboard.dismiss()
                  setPicker('Emoji')
                }
              }}
              onAttach={openMenu}
              holdCamera={holdCamera}
              onCamera={onCamera}
            />
          )}
        </View>
        {edit ? (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Save')}
            accessibilityHint={
              !edit.caption && !text.trim() ? t('To remove the message, delete it') : undefined
            }
            accessibilityState={{ disabled: !savable, busy: saving }}
            onPress={saveEdit}
            disabled={!savable || saving}
            style={({ pressed }) => [
              round,
              {
                backgroundColor: !savable
                  ? theme.btnPrimaryBgOff
                  : pressed
                    ? theme.btnPrimaryBgActive
                    : theme.accent
              }
            ]}
          >
            {saving ? (
              <ActivityIndicator color={theme.onAccent} />
            ) : (
              <Icon name='check' color={savable ? theme.onAccent : theme.btnPrimaryInkOff} />
            )}
          </Pressable>
        ) : review ? (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Send voice message')}
            onPress={voice.sendReview}
            style={({ pressed }) => [
              round,
              { backgroundColor: pressed ? theme.btnPrimaryBgActive : theme.accent }
            ]}
          >
            <Icon name='send' color={theme.onAccent} />
          </Pressable>
        ) : recording?.locked ? (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Stop recording')}
            onPress={() => voice.stopVoice()}
            style={({ pressed }) => [
              round,
              {
                backgroundColor: pressed ? theme.rowPressed : 'transparent',
                borderWidth: 1.5,
                borderColor: theme.dangerBorder
              }
            ]}
          >
            <Icon name='pause' color={theme.danger} fill />
          </Pressable>
        ) : mic || recording ? (
          <MicButton voice={voice} blocked={blocked} />
        ) : (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Send')}
            accessibilityState={{ disabled: blocked || over }}
            onPress={send}
            disabled={blocked || over || (!ready && !secure && !thread)}
            style={({ pressed }) => [
              round,
              {
                backgroundColor:
                  blocked || over
                    ? theme.btnPrimaryBgOff
                    : secure && !ready
                      ? theme.surface2
                      : pressed
                        ? theme.btnPrimaryBgActive
                        : theme.accent
              }
            ]}
          >
            <Icon
              name='send'
              color={
                blocked || over
                  ? theme.btnPrimaryInkOff
                  : secure && !ready
                    ? theme.text
                    : theme.onAccent
              }
            />
          </Pressable>
        )}
      </View>
      {picker ? (
        <Picker
          height={Math.max(260, keyboard)}
          gifs={GIFS && !secure && !thread}
          initialTab={picker}
          onPick={(value) => {
            const at = caret
            const next = text.slice(0, at) + value + text.slice(at)
            change(next)
            setCaret(at + value.length)
          }}
          onSticker={sendSticker}
          onPickGifs={async () => {
            try {
              const picks = await gifsFromLibrary()
              if (picks.problems.length) showTip(picks.problems.join(' '))
              sendGifs(picks.picked)
            } catch (err: any) {
              showTip(err?.message || t('Capy couldn’t open your photos. Try again.'))
            }
          }}
          onRecentGif={(gif: RecentGif) => {
            const file = pickedOf(gif)
            if (file) sendGifs([file])
          }}
        />
      ) : null}
      <AttachMenu
        visible={menu}
        onClose={() => setMenu(false)}
        room={room}
        thread={thread}
        free={10 - tray.length}
        onPicked={addToTray}
        onTip={showTip}
        onPicker={setPicker}
      />
    </View>
  )
}
