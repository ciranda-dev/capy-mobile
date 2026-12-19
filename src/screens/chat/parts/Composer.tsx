// The composer (the desktop's composer.js, laid out as the design's mobile.css .composer): the
// field, with + at its start (photo or video from the camera or the library, a file, a poll (1.0.21:
// the room's list only, never a thread's or a secure room's), a sticker;
// inside the pill as the desktop's attach is, 0.0.3 item 6) and emoji and the camera at its end (a
// tap opens the photo or video message panel, a hold records a video message at once), and the round
// button: the mic while the field is empty (hold to record a voice message, slide up to keep it
// recording hands-free, slide away to throw it away, let go to review it: play, seek, then Send or
// the bin; a tap records hands-free until Stop, which reviews it too; 1.0.12, 16q, and 0.0.4 item
// 10: nothing goes by itself; it goes as recorded, 1.0.17: no voice filter),
// send once there is text or a file. A text near its limit says what is left at the field's end,
// past it how much is over, and Send waits (16w); nothing is cut. Over the field: "Replying to …" (9.1), the people an '@' offers (9.1), the link's
// card (13.17) and the files picked (7.2). Under it, in the keyboard's place, the picker. A secure
// room's has no attachments, no camera and no mic (6.3); a thread's has no mic and no camera
// (12.10). Editing one of your messages (1.0.21, the design's edit-message.md §10): the strip in
// the reply bar's place says so, and that an older Capy keeps the first text; the field holds the
// message's text (its caption, for files), the round button is Save, and +, the camera and the mic
// go while it lasts. An edit is quiet: nothing of it is a draft over the room's, and nobody sees
// "typing…". The ×, Android's Back and leaving the room end it (what it had is kept apart,
// lib/sends.ts keepEdit, for the same message's next Edit).
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  I18nManager,
  Image,
  Keyboard,
  PanResponder,
  PixelRatio,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View
} from 'react-native'
import { useIsFocused, useNavigation } from '@react-navigation/native'
import * as bus from '../../../worker/bus'
import { useTheme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { t } from '../../../i18n'
import * as settings from '../../../store/settings'
import { getMe } from '../../../store/me'
import { nameOf, type Room } from '../../../store/rooms'
import { Avatar, Icon, MenuSheet, T } from '../../../ui'
import { sendText, saveDraft, draftOf, keepEdit } from '../lib/sends'
import { MAX_FILE, sendFiles, type Picked } from '../lib/files'
import { sendClip } from '../lib/clips'
import { replying, composerKey, clearReply, editing, endEdit } from '../lib/compose'
import { editCard, saveOf } from '../lib/editRules'
import { firstLink } from '../lib/links'
import { findMessage } from './Quote'
import { candidates, mentionsIn, nameOfMember, type Picked as Mention } from '../lib/mentions'
import { useLinkPreview } from '../lib/linkpreview'
import { fit, fromCamera, fromFiles, fromLibrary, gifsFromLibrary } from '../lib/pick'
import { keepCopy, pickedOf, type RecentGif } from '../lib/gifs'
import { GIFS } from '../lib/release'
import { clock, summaryOf, sizeOf, PHOTO, VIDEO } from '../lib/words'
import { Picker, type PickerTab } from './Picker'
import { LinkCard } from './LinkCard'
import { FileIcon } from './FilesView'
import { FitText } from './Fit'
import { getMedia, type Recorded, type VoiceRecording } from './media'
import { VoiceReview } from './VoiceReview'
import { TEXT, limitCount, limitLine, measure } from '../../../lib/limits'
import { tick } from './native'
import { useDevPress } from '../../../dev/press'
import * as perf from '../../../lib/perf'
import { HOLD_MS, slidAway } from '../lib/hold'

const MESSAGE = TEXT.message // 16w: the worker's own limit for a message's text
const TYPING_EVERY = 3000
const SHEET_GONE_MS = 350 // Android: a sheet's window is gone and the screen has the focus again
const MIN_VOICE_MS = 600 // shorter is a slip of the finger, not a message
const TAP_MS = 350 // let go sooner and it was a tap: it records hands-free (the desktop's HOLD_MS)
const WARM_MS = 1500 // the room settles, then the microphone's recorders get ready
const MAX_VOICE_MS = 5 * 60 * 1000 // the most a voice message holds (every device's, 16q)
const NEAR_VOICE_MS = 30 * 1000 // the line says how much is left from here
const LOCK = 70 // dp up that locks a recording
const CANCEL = 110 // dp back that throws it away
const LIVE_BARS = 34
// the empty field's height before it was measured: a line (lineHeight 21, as the system's text
// size scales it) and its padding
const fieldLine = () => 21 * PixelRatio.getFontScale() + (Platform.OS === 'ios' ? 24 : 20)

type Props = {
  room: Room
  thread?: string | null
  also?: boolean
  onCamera?: (hold: boolean) => void // the photo or video message panel, or a hold (ChatScreen)
  onCameraRelease?: () => void // a hold's finger came off
  onCameraSlide?: (cancel: boolean) => void // a hold slid away far enough to throw it away, or back
  onCameraCancel?: () => void // a hold's touch was taken by the system: thrown away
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
  const navigation = useNavigation<any>()
  perf.useUpdates('Composer')
  const key = composerKey(room.id, thread)
  const secure = !!room.secure
  const reply = replying.use(key)
  const edit = editing.use(key)
  const editRef = useRef(edit)
  editRef.current = edit
  const input = useRef<TextInput>(null)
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
  const lastTyping = useRef(0)
  // an edit keeps the card its message has while the link is that one: no page is fetched for it
  // again (a new link gets its card as a send's does)
  const link = useLinkPreview(room.id, text, secure || (!!edit && firstLink(text) === edit.link))
  // The field's one-line height (0.0.4 item 4): React Native measures a multiline field from the
  // text it last held, so a long paste sent (or cleared) left the empty field that tall. With no
  // text it is held at the height it had empty when it first drew (a line's until then); with
  // text it grows and shrinks with it, as before
  const emptyHeight = useRef<number | null>(null)
  const hadText = useRef(!!text)
  if (text) hadText.current = true
  const fieldHeight = text
    ? undefined
    : (emptyHeight.current ?? (hadText.current ? fieldLine() : undefined))

  const blocked = room.syncing || room.refused || room.waiting
  const placeholder = edit
    ? edit.caption
      ? t('Message {room}', { room: room.name || '' })
      : t('To remove the message, delete it') // a message isn't emptied: it's deleted
    : room.broken
      ? t('This room couldn’t open on this device')
      : room.refused
        ? t('This room didn’t let this device in')
        : room.syncing && !room.waiting
          ? room.here
            ? t('Opening this room…')
            : t('This room is coming over from your other devices…')
          : room.waiting
            ? t('Waiting for a member to let this device in…')
            : thread
              ? secure
                ? t('Reply in the secure room')
                : t('Reply')
              : t('Message {room}', { room: room.name || '' })

  // the keyboard's height is the picker's. The field taking the keyboard closes the picker (its
  // onFocus); the picker's own search field keeps it open
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (event) => setKeyboard(event.endCoordinates.height)
    )
    return () => show.remove()
  }, [])

  // a reply asked for from the sheet or a swipe (or an Edit): the field gets the keyboard. Android
  // raises none for a field focused while the sheet's own window still has the focus (a Modal is a
  // window of its own, gone a moment after it's told to close), and focusing it again is a no-op in
  // React Native: once the sheet is gone, a field still without its keyboard is focused anew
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

  // ---- Editing one of your messages (1.0.21): Edit in its actions puts it here (lib/compose.ts
  // editMessage). The field takes its text and the people it mentions; when the edit ends (saved,
  // cancelled, a reply started instead) it gets back what was being written before
  const editTurn = edit?.turn ?? 0
  const wasEditing = useRef(false)
  const pickedBefore = useRef<Mention[]>([])
  useEffect(() => {
    setSaving(false)
    setEditError('')
    // a draft's card isn't the edit's, nor the other way round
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

  // Ends the edit: × and Back drop its words; leaving the room keeps them for that message's next
  // Edit (never while nobody is signed in: a log out takes them)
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

  // Deleted meanwhile (by you on another device, or by whoever runs the room): the edit ends, and
  // what was in the field stays there as an ordinary draft
  const editedNow = edit ? findMessage(room, edit.id) : null
  const deletedNow = !!editedNow?.deleted
  useEffect(() => {
    if (!deletedNow) return
    saveDraft(room.id, textRef.current, thread)
    endEdit(room.id, thread)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deletedNow])

  // Android's Back ends the edit first, while this composer's screen is the one on top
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
    // an edit is quiet: it is no draft over the room's, and nobody sees "typing…" for it
    if (editRef.current) return
    saveDraft(room.id, value, thread)
    // what you're writing: "Ana is typing…" for the others, every few seconds at most
    if (!thread && value.trim() && settings.get('typing') !== false) {
      const now = Date.now()
      if (now - lastTyping.current >= TYPING_EVERY) {
        lastTyping.current = now
        bus.send({ type: 'typing', roomId: room.id })
      }
    }
  }

  const mentionList = useMemo(() => candidates(room, text, caret), [room, room.rev, text, caret])

  const pickMention = (member: any) => {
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

  // Save, while editing (1.0.21): the edit goes to the worker as a send would (the people it
  // mentions read again from the new text, its link's card as editCard says), and the bubble shows
  // it once the worker wrote it into the room. Nothing changed writes nothing; a text message isn't
  // emptied (it's deleted); a refusal keeps the strip open with the worker's sentence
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
    // a sticker is a message of its own: not while one is being edited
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

  // The "+" menu. The field lets the keyboard go first: iOS would give it back to the field once
  // the menu closes, and the field taking the keyboard closed the stickers the menu opened
  const openMenu = () => {
    input.current?.blur()
    Keyboard.dismiss()
    setMenu(true)
  }

  // From the "+" menu, once it's gone from the screen (MenuSheet runs a row then): one picker at a
  // time (pick.ts), and a failure says so in Capy's words
  const attach = async (what: 'camera' | 'library' | 'file') => {
    try {
      const list =
        what === 'camera'
          ? await fromCamera()
          : what === 'library'
            ? await fromLibrary(10 - tray.length)
            : await fromFiles()
      if (list.length) addToTray(list)
    } catch (err: any) {
      showTip(err?.message || t('That picture couldn’t be opened.'))
    }
  }

  // ---- A voice message (1.0.12, 16q; the phone's M7; 0.0.4 item 10, the desktop's voice.js
  // bindMicHold): pressing the mic records at once, with a light tick once the microphone hears;
  // held, it records for as long as it's held (slide up to keep recording hands-free, slide away
  // to throw it away) and letting go stops it into the review, where it plays, seeks and is
  // discarded or sent; a tap (let go within TAP_MS, or before the microphone opened) keeps it
  // recording hands-free until Stop, which reviews it too. Nothing reaches the room before Send.
  // A screen reader's double tap starts it hands-free.

  const [recording, setRecording] = useState<{
    locked: boolean
    cancel: boolean
    opening: boolean // pressed, the microphone not open yet: the time waits at 0:00
  } | null>(null)
  const [review, setReview] = useState<{ recorded: Recorded; reached: boolean } | null>(null)
  const rec = useRef<VoiceRecording | null>(null)
  const recState = useRef({
    turn: 0, // each press: a microphone that opens for an older one is closed again
    active: false,
    locked: false,
    cancel: false,
    released: false,
    opened: false,
    pressedAt: 0
  })
  const [levels, setLevels] = useState<number[]>([])
  const [elapsed, setElapsed] = useState(0)
  const grow = useRef(new Animated.Value(1)).current
  const toastRef = useRef(onToast)
  toastRef.current = onToast

  useEffect(() => {
    if (!recording) return
    const timer = setInterval(() => {
      const current = rec.current
      if (!current) return
      setElapsed(current.elapsed())
      setLevels((list) => [...list.slice(-(LIVE_BARS - 1)), current.level()])
      // the most a voice message holds: it stops into the review, and nothing is sent
      if (current.elapsed() >= MAX_VOICE_MS) stopVoice({ reached: true })
    }, 50)
    return () => clearInterval(timer)
  }, [recording])

  // The microphone's recorders ready before the first press (the codec worklet takes a moment to
  // load), once the room settled: opens nothing
  useEffect(() => {
    if (secure || thread) return
    const timer = setTimeout(() => getMedia()?.warm?.(), WARM_MS)
    return () => clearTimeout(timer)
  }, [secure, thread])

  // It records hands-free from here: the bin, the time and the bars, and Stop
  const lockVoice = () => {
    const state = recState.current
    if (!state.active || state.locked) return
    state.locked = true
    Animated.spring(grow, { toValue: 1, useNativeDriver: true }).start()
    setRecording((now) => now && { ...now, locked: true, cancel: false })
  }

  const startVoice = async (handsFree = false) => {
    const media = getMedia()
    const turn = recState.current.turn + 1
    recState.current = {
      turn,
      active: true,
      locked: handsFree,
      cancel: false,
      released: false,
      opened: false,
      pressedAt: Date.now()
    }
    if (!media) {
      recState.current.active = false
      showTip(t("Couldn't open the microphone."))
      return
    }
    // at once: the pill with the time, under the finger (the microphone follows)
    setElapsed(0)
    setLevels([])
    setRecording({ locked: handsFree, cancel: false, opening: true })
    if (!handsFree) Animated.spring(grow, { toValue: 1.25, useNativeDriver: true }).start()
    try {
      const made = await media.startVoice()
      const state = recState.current
      if (state.turn !== turn || !state.active) {
        made.cancel() // thrown away while the microphone opened
        return
      }
      rec.current = made
      state.opened = true
      tick()
      setRecording((now) => now && { ...now, opening: false })
    } catch (err: any) {
      if (recState.current.turn !== turn) return
      recState.current.active = false
      setRecording(null)
      Animated.spring(grow, { toValue: 1, useNativeDriver: true }).start()
      showTip(
        err?.name === 'NotAllowedError'
          ? t('Capy can’t use the microphone. Allow it in Settings.')
          : t("Couldn't open the microphone.")
      )
    }
  }

  // Throws the recording away: nothing of it leaves this phone
  const discardVoice = () => {
    const current = rec.current
    rec.current = null
    recState.current.active = false
    setRecording(null)
    setReview(null)
    Animated.spring(grow, { toValue: 1, useNativeDriver: true }).start()
    current?.cancel()
  }

  // Stops the recording into the review; one shorter than MIN_VOICE_MS is a slip and goes
  const stopVoice = async ({ reached = false }: { reached?: boolean } = {}) => {
    const current = rec.current
    if (!current) {
      // still opening: there is nothing to keep yet
      if (recState.current.active) discardVoice()
      return
    }
    rec.current = null
    recState.current.active = false
    setRecording(null)
    Animated.spring(grow, { toValue: 1, useNativeDriver: true }).start()
    if (current.elapsed() < MIN_VOICE_MS) {
      current.cancel()
      showTip(t('Hold to record, let go to review'))
      return
    }
    try {
      const recorded = await current.stop()
      if (!recorded || recorded.pieces.length === 0) return
      tick()
      setReview({ recorded, reached })
    } catch (err: any) {
      toastRef.current(err?.message ? t(err.message) : t("Couldn't open the microphone."))
    }
  }

  // Send, from the review: the only way a voice message reaches the room
  const sendReview = async () => {
    const shown = review
    setReview(null)
    if (!shown) return
    try {
      await sendClip(room.id, shown.recorded, 'voice')
      clearReply(room.id, thread)
    } catch (err: any) {
      onToast(err?.message ? t(err.message) : t("Couldn't send your message. Try again."))
    }
  }

  const sign = I18nManager.isRTL ? -1 : 1
  const holdMic = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !recState.current.active,
        onPanResponderGrant: () => {
          startVoice()
        },
        onPanResponderMove: (_, g) => {
          const state = recState.current
          if (!state.active || state.locked) return
          if (g.dy < -LOCK && !state.cancel) {
            tick('medium')
            lockVoice()
          } else {
            const cancel = g.dx * sign < -CANCEL
            if (cancel !== state.cancel) {
              state.cancel = cancel
              if (cancel) tick()
              setRecording((now) => now && { ...now, cancel })
            }
          }
        },
        onPanResponderRelease: () => {
          const state = recState.current
          state.released = true
          if (!state.active || state.locked) return
          if (state.cancel) discardVoice()
          // a tap, or let go before the microphone opened: it goes on hands-free
          else if (!state.opened || Date.now() - state.pressedAt < TAP_MS) lockVoice()
          else stopVoice()
        },
        onPanResponderTerminate: () => {
          const state = recState.current
          state.released = true
          if (state.active && !state.locked) discardVoice()
        },
        onPanResponderTerminationRequest: () => false
      }),
    [room.id, thread]
  )

  // ---- The camera button (0.0.3 item 5): a tap opens the photo or video message panel; held for
  // HOLD_MS it records a video message at once (parts/HoldRecorder.tsx), for as long as it's held
  // wherever the finger goes, sent when it's let go, thrown away when it slid toward the field's
  // start first (as the mic's hold does) or the system took the touch
  const camHold = useRef({
    timer: null as ReturnType<typeof setTimeout> | null,
    held: false,
    cancel: false
  })
  const camLatest = useRef({ onCamera, onCameraRelease, onCameraSlide, onCameraCancel })
  camLatest.current = { onCamera, onCameraRelease, onCameraSlide, onCameraCancel }
  const holdCamera = useMemo(() => {
    const clear = () => {
      const state = camHold.current
      if (state.timer) clearTimeout(state.timer)
      state.timer = null
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        const state = camHold.current
        clear()
        state.held = false
        state.cancel = false
        // its haptics are the overlay's (HoldRecord): a tick when it records, and at the cancel line
        state.timer = setTimeout(() => {
          state.timer = null
          state.held = true
          camLatest.current.onCamera?.(true)
        }, HOLD_MS)
      },
      onPanResponderMove: (_, g) => {
        const state = camHold.current
        if (!state.held) return
        const cancel = slidAway(g.dx, I18nManager.isRTL)
        if (cancel === state.cancel) return
        state.cancel = cancel
        camLatest.current.onCameraSlide?.(cancel)
      },
      onPanResponderRelease: () => {
        const state = camHold.current
        const tapped = state.timer !== null
        clear()
        if (tapped) camLatest.current.onCamera?.(false)
        else if (state.held) camLatest.current.onCameraRelease?.()
        state.held = false
      },
      onPanResponderTerminate: () => {
        const state = camHold.current
        clear()
        if (state.held) camLatest.current.onCameraCancel?.()
        state.held = false
      },
      // held, the touch is the recording's: no list or sheet takes it over
      onPanResponderTerminationRequest: () => !camHold.current.held
    })
  }, [])
  useEffect(
    () => () => {
      if (camHold.current.timer) clearTimeout(camHold.current.timer)
    },
    []
  )

  // a dev build's presses with no tap (src/dev/press.ts): what VoiceOver does with the mic, Stop
  // and Send, so a simulator that can't be tapped checks the same flow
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
      ? () => startVoice(true)
      : null
  )
  useDevPress(t('Stop recording'), recording?.locked ? () => stopVoice() : null)
  useDevPress(
    t('Attach'),
    !edit && !secure && !recording && !review && !blocked ? () => openMenu() : null
  )
  useDevPress(t('Send voice message'), review ? () => sendReview() : null)
  useDevPress(
    t('Send'),
    !edit && !blocked && text.trim() && measure(text, MESSAGE).over <= 0 && !recording && !review
      ? send
      : null
  )
  useDevPress(t('Save'), edit && !blocked ? () => saveEdit() : null)
  useDevPress(t('Cancel editing'), edit ? cancelEdit : null)

  // The line over the composer (compnote, M7·b/d/e): what a slide does while held, the time left
  // near 5:00, and why the review stopped at 5:00. It sits over the list, so nothing moves
  const left = MAX_VOICE_MS - elapsed
  const voiceNote = recording
    ? left <= NEAR_VOICE_MS
      ? t('{time} left', { time: clock(Math.max(0, left)) })
      : recording.locked || recording.cancel
        ? ''
        : t('Slide up to keep recording hands-free')
    : review?.reached
      ? t('Voice messages are up to 5 minutes')
      : ''

  // ---- Drawing

  const ready = text.trim().length > 0 || tray.length > 0
  const over = measure(text, MESSAGE).over > 0 // too long: Send off, nothing cut (16w)
  const counter = limitCount(text, MESSAGE)
  const mic = !edit && !secure && !thread && !ready
  // Save, while editing: a text message can't be emptied (it's deleted), nor go past its limit
  const savable = !!edit && !blocked && !over && (edit.caption || text.trim().length > 0)
  const replyName = reply ? (reply.mine ? t('yourself') : nameOf(room, reply.from)) : ''

  const bars = (
    <View
      style={{
        flex: 1,
        height: 26,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2,
        overflow: 'hidden'
      }}
    >
      {Array.from({ length: LIVE_BARS }, (_, i) => {
        const level = levels[i - (LIVE_BARS - levels.length)] ?? 0
        return (
          <View
            key={i}
            style={{
              width: 3,
              borderRadius: 2,
              height: Math.max(3, Math.min(1, level * 1.6) * 26),
              backgroundColor: theme.text3
            }}
          />
        )
      })}
    </View>
  )

  return (
    <View>
      {voiceNote ? (
        <View
          pointerEvents='none'
          accessibilityLiveRegion='polite'
          style={{
            position: 'absolute',
            bottom: '100%',
            left: 0,
            right: 0,
            height: 22,
            justifyContent: 'center',
            backgroundColor: theme.bg,
            zIndex: 1
          }}
        >
          <T
            size={12.5}
            align='center'
            color={review?.reached ? theme.warning : theme.text3}
            numberOfLines={1}
          >
            {voiceNote}
          </T>
        </View>
      ) : null}
      {tip ? (
        <View
          accessibilityLiveRegion='polite'
          style={{
            position: 'absolute',
            bottom: '100%',
            left: 12,
            right: 12,
            marginBottom: 6,
            padding: 10,
            borderRadius: 12,
            backgroundColor: theme.surface2,
            borderWidth: 1,
            borderColor: theme.borderStrong,
            zIndex: 2
          }}
        >
          <T size={13} color={theme.text2}>
            {tip}
          </T>
        </View>
      ) : null}
      {mentionList ? (
        <View
          accessibilityLabel={t('People in this room')}
          style={{
            marginHorizontal: 12,
            marginBottom: 6,
            paddingVertical: 6,
            borderRadius: 14,
            backgroundColor: theme.panel,
            borderWidth: 1,
            borderColor: theme.borderStrong
          }}
        >
          <T
            size={11}
            weight={700}
            muted
            style={{ paddingHorizontal: 12, paddingBottom: 4, letterSpacing: 0.6 }}
          >
            {t('Mention someone').toUpperCase()}
          </T>
          {mentionList.items.map((member) => (
            <Pressable
              key={member.key}
              accessibilityRole='button'
              accessibilityLabel={nameOfMember(member)}
              onPress={() => pickMention(member)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                minHeight: 44,
                paddingHorizontal: 12,
                backgroundColor: pressed ? theme.surface2 : 'transparent'
              })}
            >
              <Avatar
                name={nameOfMember(member)}
                look={member.look}
                photo={member.photo}
                size={28}
                presence={member.online ? member.presence || 'active' : null}
                background={theme.panel}
              />
              <T size={15} weight={600} numberOfLines={1}>
                {nameOfMember(member)}
              </T>
            </Pressable>
          ))}
        </View>
      ) : null}
      {edit ? (
        // the edit strip (the design's .pstrip), in the reply bar's place: what is being edited,
        // and that an older Capy keeps showing the first text; a refusal says the worker's reason
        <View
          accessibilityLiveRegion='polite'
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 10,
            marginHorizontal: 12,
            marginBottom: 6,
            paddingVertical: 10,
            paddingStart: 12,
            paddingEnd: 6,
            borderRadius: 14,
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.borderStrong,
            borderStartWidth: 3,
            borderStartColor: theme.accent
          }}
        >
          <View style={{ marginTop: 2 }}>
            <Icon name='pencil' size={18} color={theme.accent} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T size={12.5} weight={700} color={theme.accent} numberOfLines={1}>
              {t(edit.title)}
            </T>
            <T
              size={13}
              lineHeight={17.5}
              color={editError ? theme.danger : theme.text3}
              numberOfLines={2}
            >
              {editError
                ? t("Couldn't save the edit: {reason}", { reason: editError })
                : t(
                    'Someone on a Capy before 1.0.21 or a phone before 0.0.11 keeps seeing the first text.'
                  )}
            </T>
          </View>
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Cancel editing')}
            onPress={cancelEdit}
            style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name='x' size={18} color={theme.text3} />
          </Pressable>
        </View>
      ) : null}
      {reply ? (
        <View
          accessibilityLiveRegion='polite'
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            marginHorizontal: 12,
            marginBottom: 6,
            paddingVertical: 6,
            paddingStart: 12,
            paddingEnd: 6,
            borderRadius: 14,
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.borderStrong,
            borderStartWidth: 3,
            borderStartColor: theme.accent
          }}
        >
          <Icon name='reply' size={18} color={theme.accent} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={12.5} weight={700} color={theme.accent} numberOfLines={1}>
              {t('Replying to {name}', { name: replyName })}
            </T>
            <T size={13} muted numberOfLines={1}>
              {summaryOf(reply)}
            </T>
          </View>
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Cancel reply')}
            onPress={() => clearReply(room.id, thread)}
            style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name='x' size={18} color={theme.text3} />
          </Pressable>
        </View>
      ) : null}
      {link.state ? (
        <View style={{ marginHorizontal: 12, marginBottom: 6 }}>
          <LinkCard
            bar
            open={false}
            loading={!link.state.card}
            preview={{ url: link.state.url, ...link.state.card, image: link.state.thumb }}
          />
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Remove link preview')}
            onPress={link.drop}
            style={{
              position: 'absolute',
              end: 4,
              top: 13,
              width: 40,
              height: 40,
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Icon name='x' size={18} color={theme.text3} />
          </Pressable>
        </View>
      ) : null}
      {!edit && (tray.length > 0 || notice) ? (
        <View style={{ marginHorizontal: 12, marginBottom: 6, gap: 6 }}>
          {tray.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {tray.map((file, i) => (
                <View
                  key={file.uri + i}
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: 12,
                    overflow: 'hidden',
                    backgroundColor: theme.surface2,
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  {PHOTO.test(file.type) ? (
                    <Image source={{ uri: file.uri }} style={{ width: 72, height: 72 }} />
                  ) : VIDEO.test(file.type) ? (
                    <Icon name='video' color={theme.text3} />
                  ) : (
                    <FileIcon name={file.name} type={file.type} />
                  )}
                  <View style={{ position: 'absolute', bottom: 2, left: 4, right: 4 }}>
                    <T
                      size={9.5}
                      mono
                      color={PHOTO.test(file.type) ? '#fff' : theme.text3}
                      numberOfLines={1}
                    >
                      {sizeOf(file.size)}
                    </T>
                  </View>
                  <Pressable
                    accessibilityRole='button'
                    accessibilityLabel={t('Remove {name}', { name: file.name })}
                    onPress={() => setTray((list) => list.filter((_, at) => at !== i))}
                    hitSlop={6}
                    style={{
                      position: 'absolute',
                      top: 3,
                      end: 3,
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: 'rgba(5,4,12,0.62)',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <Icon name='x' size={13} color='#fff' />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          ) : null}
          {notice ? (
            <T size={12.5} color={theme.warning}>
              {notice}
            </T>
          ) : null}
        </View>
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
        {recording || review ? (
          // the pill keeps its box in every state: recording, slid away, hands-free, the review
          <View
            accessibilityLiveRegion='polite'
            accessibilityLabel={
              review
                ? t('Recorded {time}', { time: clock(review.recorded.duration) })
                : t('Recording a voice message')
            }
            style={{
              flex: 1,
              minHeight: 46,
              borderRadius: 23,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingHorizontal: 14,
              backgroundColor: recording?.cancel ? theme.dangerSoft : theme.surface,
              borderWidth: 1,
              borderColor: recording?.cancel ? theme.dangerBorder : theme.accentBorder
            }}
          >
            {review ? (
              <VoiceReview recorded={review.recorded} onDiscard={discardVoice} />
            ) : (
              <>
                {recording?.locked ? (
                  <Pressable
                    accessibilityRole='button'
                    accessibilityLabel={t('Delete recording')}
                    onPress={discardVoice}
                    hitSlop={10}
                  >
                    <Icon name='trash' size={20} color={theme.text2} />
                  </Pressable>
                ) : null}
                <View
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: 5,
                    backgroundColor: theme.dangerStrong,
                    // lit once the microphone hears (a press shows the pill at once)
                    opacity: recording?.opening ? 0.35 : 1
                  }}
                />
                <FitText size={13} mono shown={clock(elapsed)} variants={['00:00']} />
                {recording?.locked ? (
                  bars
                ) : (
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    {recording?.cancel ? null : (
                      <Icon
                        name={I18nManager.isRTL ? 'chev-r' : 'chev-l'}
                        size={14}
                        color={theme.text3}
                      />
                    )}
                    <T
                      size={13}
                      color={recording?.cancel ? theme.danger : theme.text3}
                      numberOfLines={1}
                      style={{ flex: 1 }}
                    >
                      {recording?.cancel ? t('Let go to throw it away') : t('Slide away to cancel')}
                    </T>
                  </View>
                )}
              </>
            )}
          </View>
        ) : (
          <View
            style={{
              flex: 1,
              minHeight: 46,
              borderRadius: 23,
              backgroundColor: blocked ? theme.btn2BgOff : theme.surface,
              borderWidth: 1,
              borderColor: over
                ? theme.dangerStrong
                : edit
                  ? theme.accent
                  : secure
                    ? theme.dangerBorder
                    : theme.accentBorder,
              flexDirection: 'row',
              alignItems: 'flex-end',
              paddingStart: secure || edit ? 12 : 6,
              paddingEnd: 8,
              gap: 8
            }}
          >
            {/* "+" inside the pill at its start (the desktop's attach, 0.0.3 item 6): the same
                quiet icon as the emoji and the camera at its end; a secure room has none */}
            {secure || edit ? null : (
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={t('Attach')}
                accessibilityState={{ disabled: !!blocked }}
                onPress={openMenu}
                disabled={blocked}
                hitSlop={{ top: 4, bottom: 4, left: 6, right: 0 }}
                style={{ width: 32, height: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name='plus' color={blocked ? theme.btn2InkOff : theme.text3} />
              </Pressable>
            )}
            <View style={{ flex: 1 }}>
              <TextInput
                ref={input}
                value={text}
                onChangeText={change}
                onLayout={(event) => {
                  // the natural height of the empty field, measured once, while it isn't held
                  if (text || fieldHeight !== undefined || emptyHeight.current !== null) return
                  emptyHeight.current = Math.round(event.nativeEvent.layout.height)
                }}
                selection={forced}
                onSelectionChange={(event) => {
                  setCaret(event.nativeEvent.selection.end)
                  if (forced) setForced(undefined)
                }}
                onFocus={() => setPicker(null)}
                accessibilityLabel={
                  edit ? t(edit.title) : thread ? t('Reply in thread') : t('Message')
                }
                accessibilityHint={
                  over ? limitLine(text, MESSAGE) : counter || (text ? undefined : placeholder)
                }
                editable={!blocked}
                multiline
                contextMenuHidden={secure}
                textAlignVertical='center'
                style={{
                  color: theme.text,
                  fontFamily: fonts[400],
                  fontSize: 16,
                  lineHeight: 21,
                  maxHeight: 132,
                  height: fieldHeight,
                  paddingTop: Platform.OS === 'ios' ? 12 : 10,
                  paddingBottom: Platform.OS === 'ios' ? 12 : 10,
                  writingDirection: I18nManager.isRTL ? 'rtl' : 'ltr'
                }}
              />
              {/* the placeholder as one line, cut with an ellipsis (0.0.2 item 21): a multiline
                  field's own wraps "Message <a long room name>" and grows the pill with it */}
              {text ? null : (
                <View
                  pointerEvents='none'
                  accessibilityElementsHidden
                  importantForAccessibility='no-hide-descendants'
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    start: 0,
                    end: 0,
                    justifyContent: 'center'
                  }}
                >
                  <T size={16} lineHeight={21} color={theme.text4} numberOfLines={1}>
                    {placeholder}
                  </T>
                </View>
              )}
            </View>
            {counter ? (
              // the limit's counter at the field's end (M7·f/h): what is left, or how much is over
              <View
                accessibilityLiveRegion={over ? 'polite' : 'none'}
                style={{ height: 44, justifyContent: 'center' }}
              >
                <T size={12} mono color={over ? theme.danger : theme.text4}>
                  {counter}
                </T>
              </View>
            ) : null}
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={picker ? t('Keyboard') : t('Emoji')}
              accessibilityState={{ expanded: !!picker }}
              onPress={() => {
                if (picker) {
                  setPicker(null)
                  input.current?.focus()
                } else {
                  Keyboard.dismiss()
                  setPicker('Emoji')
                }
              }}
              disabled={blocked}
              style={{ height: 44, justifyContent: 'center' }}
            >
              <Icon name='smile' color={picker ? theme.accent : theme.text3} />
            </Pressable>
            {!edit && !secure && !thread && onCamera ? (
              <View
                {...(blocked ? {} : holdCamera.panHandlers)}
                accessible
                accessibilityRole='button'
                accessibilityLabel={t('Photo or video message')}
                accessibilityHint={t('Hold to record a video message')}
                accessibilityState={{ disabled: !!blocked }}
                // a screen reader's double tap: the panel, where Video records with its own button
                accessibilityActions={[{ name: 'activate' }]}
                onAccessibilityAction={() => !blocked && onCamera(false)}
                onAccessibilityTap={() => !blocked && onCamera(false)}
                style={{ height: 44, justifyContent: 'center' }}
              >
                <Icon name='camera' color={theme.text3} />
              </View>
            ) : null}
          </View>
        )}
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
            onPress={sendReview}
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
            onPress={() => stopVoice()}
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
          <View>
            {recording && !recording.locked && !recording.cancel ? (
              <View
                pointerEvents='none'
                style={{
                  position: 'absolute',
                  bottom: 62,
                  alignSelf: 'center',
                  width: 40,
                  paddingVertical: 10,
                  borderRadius: 20,
                  alignItems: 'center',
                  gap: 4,
                  backgroundColor: theme.surface2,
                  borderWidth: 1,
                  borderColor: theme.borderStrong
                }}
              >
                <Icon name='lock' size={18} color={theme.text2} />
                <View style={{ transform: [{ rotate: '180deg' }] }}>
                  <Icon name='chev-d' size={16} color={theme.text3} />
                </View>
              </View>
            ) : null}
            <Animated.View
              {...(blocked ? {} : holdMic.panHandlers)}
              accessible
              accessibilityRole='button'
              accessibilityLabel={t('Record voice message')}
              accessibilityHint={t('Hold to record, let go to review')}
              accessibilityState={{ disabled: !!blocked }}
              // a screen reader's double tap: hands-free, Stop then reviews it
              accessibilityActions={[{ name: 'activate' }]}
              onAccessibilityAction={() => {
                if (!blocked && !recState.current.active) startVoice(true)
              }}
              onAccessibilityTap={() => {
                if (!blocked && !recState.current.active) startVoice(true)
              }}
              style={[
                round,
                {
                  backgroundColor: blocked
                    ? theme.btnPrimaryBgOff
                    : recording
                      ? theme.dangerStrong
                      : theme.accent,
                  transform: [{ scale: grow }]
                }
              ]}
            >
              <Icon
                name='mic'
                color={blocked ? theme.btnPrimaryInkOff : recording ? '#fff' : theme.onAccent}
              />
            </Animated.View>
          </View>
        ) : (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Send')}
            accessibilityState={{ disabled: !!blocked || over }}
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
      <MenuSheet
        visible={menu}
        onClose={() => setMenu(false)}
        items={[
          {
            icon: 'camera',
            label: t('Camera'),
            hint: t('Take a photo or a video'),
            run: () => attach('camera')
          },
          { icon: 'image', label: t('Photos and videos'), run: () => attach('library') },
          {
            icon: 'doc',
            label: t('File'),
            hint: t('Up to {size}', { size: sizeOf(MAX_FILE) }),
            run: () => attach('file')
          },
          // 1.0.21: a poll is a message of the room's own list, never a thread's (a secure room's
          // composer has no + at all); muted, nobody posts one
          ...(!thread && !secure && !room.chatMuted && !room.banned
            ? [
                {
                  icon: 'chart',
                  label: t('Poll'),
                  hint: t('Everyone sees who voted for what'),
                  run: () => navigation.navigate('chat.Poll', { roomId: room.id })
                }
              ]
            : []),
          {
            icon: 'sticker',
            label: t('Stickers'),
            run: () => {
              Keyboard.dismiss()
              setPicker('Stickers')
            }
          },
          ...(GIFS && !thread
            ? [
                {
                  icon: 'image',
                  label: t('GIFs'),
                  run: () => {
                    Keyboard.dismiss()
                    setPicker('GIFs')
                  }
                }
              ]
            : [])
        ]}
      />
    </View>
  )
}

const round = {
  width: 46,
  height: 46,
  borderRadius: 23,
  alignItems: 'center' as const,
  justifyContent: 'center' as const
}
