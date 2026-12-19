// B3, a room's chat (and E2, a secure room's): the top bar, the strips (a secure room's, or nobody
// else online), the messages over the chat's backdrop, the composer and the line under it that says
// what protects the room. A long press on a message opens its actions (B4); a thread opens as a page
// (B5); photos open full size. Since 1.0.21 your own message's Edit opens in the composer, and a
// message translated on this phone shows its translation under its text. The desktop's
// views/chat.js and chat/messages.js, for a phone.
/* global __DEV__ */
import { useCallback, useEffect, useState } from 'react'
import { Image, Keyboard, KeyboardAvoidingView, Platform, View } from 'react-native'
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import {
  closeRoom,
  onEvent,
  onlineMembers,
  openRoom,
  presentMembers,
  useRoom
} from '../../store/rooms'
import { useCatching } from '../../store/sync'
import * as ballots from '../../store/ballots'
import { EmptyState, Icon, Screen, Strip, T, TopBar } from '../../ui'
import { ChatHeader } from './parts/Header'
import { MessageList } from './parts/MessageList'
import { Composer } from './parts/Composer'
import { ActionsSheet } from './parts/ActionsSheet'
import { WhoReacted } from './parts/Reactions'
import { Viewer, type ViewerItem } from './parts/Viewer'
import { CameraPanel } from './parts/CameraPanel'
import { HoldRecorder } from './parts/HoldRecorder'
import { Toast, useToast } from './parts/Toast'
import { TranslatePick } from './parts/TranslatePick'
import { ScreenCapture } from './parts/native'
import { getMedia, type Recorded } from './parts/media'
import { editMessage, replyTo } from './lib/compose'
import { devMessage, devSwipe, dumpChat, roomIdOf } from './lib/dev'
import { tookScreenshot } from './lib/screenshots'
import { sendFiles } from './lib/files'
import { fromCamera, fit } from './lib/pick'
import { wire } from './lib/wire'
import { eraseRule } from './lib/secureClock'
import { stopShareForSecure } from '../call'
import { useKeyboardLift } from '../../ui/keyboard'
import * as perf from '../../lib/perf'

const PATTERN = require('../../../assets/images/chat-pattern-tile.png')

// What the worker answers a post while you're muted (9.10)
const MUTED = 'You’re muted in this room'

// Why a secure room is gone (the desktop's 1.0.12 secure.js erasedReason): what this phone did,
// and that the others do it as they hear it, never a claim about every device (P27)
function erasedReason(reason: string) {
  if (reason === 'ended') {
    return t('Its call ended, so this device threw away its keys. The others do as they hear it.')
  }
  if (reason === 'timer') {
    return t(
      'Its day ran out, so this device threw away its keys. The others do when theirs runs out.'
    )
  }
  if (reason === 'owner') {
    return t(
      'Its owner erased it, so this device threw away its keys. The others do as they hear it.'
    )
  }
  return t('You erased it from this device. Its keys are gone.')
}

// The chat's backdrop: the pattern tile (brand/chat-pattern-tile.svg) at the theme's strength
export function Backdrop() {
  const theme = useTheme()
  return (
    <Image
      source={PATTERN}
      resizeMode='repeat'
      tintColor={theme.chatPattern}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: '100%',
        height: '100%',
        opacity: theme.patternOpacity
      }}
    />
  )
}

// A worker's refusal, as the desktop says it (chat.js bus 'error')
export function refusalOf(request: string, message: string) {
  // an edit's refusal is said in its strip, where its words still are (1.0.21)
  if (request === 'edit-message') return null
  if (message === MUTED) return t('You’re muted in this room')
  switch (request) {
    case 'pin':
      return t("Couldn't change the pin. Try again.")
    case 'set-reaction':
      return t("Couldn't react. Try again.")
    case 'delete-message':
      return t("Couldn't delete the message. Try again.")
    case 'remove-preview':
    case 'hide-preview':
      return t("Couldn't remove the preview. Try again.")
    case 'remove-files':
      return t("Couldn't free up the space. Try again.")
    case 'set-task':
      return t("Couldn't change the task. Try again.")
    case 'add-files':
    case 'file-add':
      return t(message)
    default:
      return null
  }
}

export function ChatScreen() {
  perf.useUpdates('ChatScreen')
  const keyboardInset = useKeyboardLift()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const route = useRoute<any>()
  const roomId = roomIdOf(route.params?.roomId)
  const room = useRoom(roomId)
  const toast = useToast()
  const show = toast.show
  const [selected, setSelected] = useState<any | null>(null)
  const [who, setWho] = useState<{ id: string; emoji: string | null } | null>(null)
  const [viewer, setViewer] = useState<{ items: ViewerItem[]; at: number } | null>(null)
  // the camera panel (a tap; video: opened on Video; take: a held recording to review, note: why it
  // stopped), or a hold recording a video message, with whether the finger slid away (cancel) and
  // came off (released)
  const [camera, setCamera] = useState<{
    hold: boolean
    released: boolean
    cancel: boolean
    video?: boolean
    take?: Recorded
    note?: string
  } | null>(null)
  const [erased, setErased] = useState<string | null>(null)
  const [keyboard, setKeyboard] = useState(false)
  const [jumpTo, setJumpTo] = useState<string | null>(route.params?.messageId ?? null)
  // who's online takes a moment to be known after a room opens: the strip that says nobody is
  // waits that long, so it never flashes; and while Capy is still looking for the people in your
  // rooms after it opened or came back (store/sync.ts), the rooms' strip says that instead
  const looking = useCatching()
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    setSettled(false)
    const timer = setTimeout(() => setSettled(true), 5000)
    return () => clearTimeout(timer)
  }, [roomId])

  useEffect(() => wire(), [])
  const dump = route.params?.dump
  useEffect(() => {
    if (dump) dumpChat(room)
  }, [dump, room, room?.rev])
  // dev builds only: &sheet=<message id | last> opens a message's actions, as a long press does
  const sheet = route.params?.sheet
  useEffect(() => {
    if (__DEV__ && sheet === 'none') setSelected(null)
    const message = devMessage(room, sheet)
    if (message) setSelected(message)
  }, [sheet, room])
  // dev builds only: &swipe=<message id | last>&dx=<dp>&release=1 swipes that row to reply, as a
  // finger would (lib/dev.ts devSwipe)
  const swipeParam = route.params?.swipe
  const swipeDx = Number(route.params?.dx) || 0
  const swipeRelease = route.params?.release === '1'
  useEffect(() => {
    const message = devMessage(room, swipeParam)
    if (message) devSwipe(message.id, swipeDx, swipeRelease)
    // once per link: the room changing doesn't swipe it again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swipeParam, swipeDx, swipeRelease])
  useEffect(() => {
    if (route.params?.messageId) setJumpTo(String(route.params.messageId))
  }, [route.params?.messageId])

  // The room on screen: where its news start, its tasks; a secure room keeps out of screenshots
  // and recordings (Android's FLAG_SECURE, iOS's own), and its card in the app switcher is blurred
  const secure = !!room?.secure
  useFocusEffect(
    useCallback(() => {
      if (!roomId) return
      openRoom(roomId)
      // 1.0.21: its polls, proposals and the approvals of its minutes (none in a secure room)
      if (!secure) ballots.ask(roomId)
      if (secure) {
        // 0.0.4 item 6: a secure room shares no screen, so a share of yours stops first
        stopShareForSecure()
        ScreenCapture.preventScreenCaptureAsync('secure-room').catch(() => {})
        if (Platform.OS === 'ios') {
          ScreenCapture.enableAppSwitcherProtectionAsync(0.9).catch(() => {})
        }
      }
      return () => {
        closeRoom(roomId)
        if (secure) {
          ScreenCapture.allowScreenCaptureAsync('secure-room').catch(() => {})
          if (Platform.OS === 'ios') {
            ScreenCapture.disableAppSwitcherProtectionAsync().catch(() => {})
          }
        }
      }
    }, [roomId, secure])
  )

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (event) => {
        perf.mark('keyboard shown ' + Math.round(event?.endCoordinates?.height || 0))
        setKeyboard(true)
      }
    )
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => {
        perf.mark('keyboard hidden')
        setKeyboard(false)
      }
    )
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])

  // Perf builds (src/lib/perf.ts): while the chat is open, its renders, how long each held the
  // JavaScript thread, the keyboard's comings and goings and the thread's stalls (a call's own
  // measures go on unmixed)
  useEffect(() => {
    if (!perf.idle()) return
    perf.begin('chat')
    return () => perf.end('end', 'chat')
  }, [])

  // iOS says when a screenshot is taken (it can't be kept from one): a secure room hears of it
  useEffect(() => {
    if (!secure || Platform.OS !== 'ios') return
    const sub = ScreenCapture.addScreenshotListener(() => tookScreenshot(roomId))
    return () => sub.remove()
  }, [secure, roomId])

  useEffect(
    () =>
      onEvent((event) => {
        if (event.type === 'gone' && event.roomId === roomId) {
          if (event.erased) setErased(event.erased)
          else if (navigation.canGoBack()) navigation.goBack()
        } else if (event.type === 'error' && (!event.roomId || event.roomId === roomId)) {
          const words = refusalOf(event.request, event.message)
          if (words) show(words)
        }
      }),
    [roomId, navigation, show]
  )

  const [toNewest, setToNewest] = useState(0)
  const onReply = useCallback(
    (message: any) => {
      setSelected(null)
      replyTo(roomId, message)
      setToNewest((n) => n + 1)
    },
    [roomId]
  )
  // Edit (1.0.21): the composer takes it, and the list shows and lights the bubble being edited
  const onEdit = useCallback(
    (message: any) => {
      setSelected(null)
      editMessage(roomId, message)
      setJumpTo(message.id)
    },
    [roomId]
  )
  const onOpenThread = useCallback(
    (id: string) => navigation.navigate('chat.Thread', { roomId, id }),
    [navigation, roomId]
  )
  const onLongPress = useCallback((message: any) => {
    Keyboard.dismiss()
    setSelected(message)
  }, [])
  const onJump = useCallback((id: string) => setJumpTo(id), [])
  const onWho = useCallback((id: string, emoji: string | null) => setWho({ id, emoji }), [])
  const onOpenMedia = useCallback((items: ViewerItem[], at: number) => setViewer({ items, at }), [])

  if (erased !== null) {
    return (
      <Screen>
        <TopBar back={t('Rooms')} />
        <View style={{ flex: 1 }}>
          <EmptyState title={t('This room was erased')} text={erasedReason(erased)}>
            <T size={14.5} muted align='center'>
              {t(
                'Capy removed all it kept of it on this device. What the disk keeps of removed files until it reuses the space isn’t reached; full-disk encryption covers that.'
              )}
            </T>
          </EmptyState>
        </View>
      </Screen>
    )
  }
  if (!room || room.name === null) {
    return <Screen>{null}</Screen>
  }

  const others = presentMembers(room).filter((member) => !member.me)
  const nobody =
    !secure &&
    settled &&
    !looking &&
    room.loaded &&
    others.length > 0 &&
    onlineMembers(room).filter((m) => !m.me).length === 0

  const openCamera = async (hold: boolean) => {
    if (getMedia()) {
      Keyboard.dismiss()
      setCamera({ hold, released: false, cancel: false })
      return
    }
    // no camera of the media area in this build: the system's camera takes a photo or a video,
    // which goes as a picked one
    if (hold) return
    try {
      const picks = fit(await fromCamera())
      if (picks.problems.length) toast.show(picks.problems.join(' '))
      if (picks.picked.length) sendFiles(room.id, picks.picked)
    } catch (err: any) {
      toast.show(err?.message || t("Couldn't open the camera."))
    }
  }

  return (
    <Screen edges={['top']} style={secure ? { backgroundColor: theme.dangerSoft } : undefined}>
      <ChatHeader room={room} onInfo={() => navigation.navigate('rooms.Info', { roomId })} />
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: theme.bg, paddingBottom: keyboardInset }}
        // Android lifts the screen above the keyboard itself (ui/keyboard.ts useKeyboardLift): edge
        // to edge, the window doesn't resize for it
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {secure ? (
          <Strip
            icon='lock'
            style={{
              marginTop: 8,
              backgroundColor: theme.dangerSoft,
              borderColor: theme.dangerBorder
            }}
          >
            <T size={13} color={theme.danger}>
              {eraseRule() + ' ' + t('Nothing is kept but this chat.')}
            </T>
          </Strip>
        ) : nobody ? (
          <Strip style={{ marginTop: 8 }}>
            <T size={13} color={theme.text2}>
              <T size={13} weight={700} color={theme.text2}>
                {t('Nobody is connected to you right now.') + ' '}
              </T>
              {t(
                'What you send waits on the blind peers and reaches them when they open Capy; a call can’t ring anyone now.'
              )}
            </T>
          </Strip>
        ) : null}
        <View style={{ flex: 1, overflow: 'hidden' }}>
          <Backdrop />
          <MessageList
            room={room}
            selected={selected?.id ?? null}
            jumpTo={jumpTo}
            onJumped={() => {
              setJumpTo(null)
              if (route.params?.messageId) navigation.setParams({ messageId: undefined })
            }}
            onMissing={() => show(t('Couldn’t find that message here.'))}
            toNewest={toNewest}
            onLongPress={onLongPress}
            onReply={onReply}
            onOpenThread={onOpenThread}
            onJump={onJump}
            onWho={onWho}
            onOpenMedia={onOpenMedia}
            onToast={show}
          />
          {/* a hold on the composer's camera button records over the messages, so the pill and
              the button stay where the finger is (0.0.3 item 5) */}
          {camera?.hold ? (
            <HoldRecorder
              released={camera.released}
              cancel={camera.cancel}
              onPanel={() =>
                setCamera({ hold: false, released: false, cancel: false, video: true })
              }
              onReview={(take, note) =>
                setCamera({ hold: false, released: false, cancel: false, video: true, take, note })
              }
              onClose={() => setCamera(null)}
              onToast={toast.show}
            />
          ) : null}
          <Toast text={toast.text} />
        </View>
        <View
          style={{
            backgroundColor: theme.bg,
            borderTopWidth: 1,
            borderColor: theme.border,
            paddingBottom: keyboard ? 0 : insets.bottom
          }}
        >
          {room.banned || room.chatMuted ? (
            <View
              style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: 16 }}
              accessibilityLiveRegion='polite'
            >
              <Icon name={room.banned ? 'x' : 'mic-off'} size={18} color={theme.text3} />
              <T size={14} muted style={{ flex: 1 }}>
                {room.banned
                  ? t('You were removed from this room. You can still read what was said here.')
                  : t(
                      'You’re muted in this room. You can still read it, and write again once you’re unmuted.'
                    )}
              </T>
            </View>
          ) : (
            <Composer
              room={room}
              onToast={toast.show}
              onCamera={secure ? undefined : openCamera}
              onCameraRelease={() =>
                setCamera((now) => (now?.hold ? { ...now, released: true } : now))
              }
              onCameraSlide={(cancel) =>
                setCamera((now) => (now?.hold && !now.released ? { ...now, cancel } : now))
              }
              onCameraCancel={() =>
                setCamera((now) => (now?.hold ? { ...now, cancel: true, released: true } : now))
              }
            />
          )}
          {keyboard ? null : (
            <View
              style={{
                flexDirection: 'row',
                gap: 5,
                alignItems: 'center',
                justifyContent: 'center',
                paddingBottom: 4
              }}
            >
              <Icon name='lock' size={12} color={secure ? theme.danger : theme.text4} />
              <T size={11} faint numberOfLines={1}>
                {secure
                  ? t('Secure room · members connect by key · only this chat, until it’s erased')
                  : t('Encrypted so only this room can read it · peer to peer')}
              </T>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
      {selected ? (
        <ActionsSheet
          room={room}
          message={selected}
          onClose={() => setSelected(null)}
          onReply={onReply}
          onEdit={onEdit}
          onOpenThread={onOpenThread}
          onWho={onWho}
          onToast={toast.show}
        />
      ) : null}
      {who ? (
        <WhoReacted room={room} messageId={who.id} emoji={who.emoji} onClose={() => setWho(null)} />
      ) : null}
      <TranslatePick room={room} />
      {viewer ? (
        <Viewer items={viewer.items} at={viewer.at} onClose={() => setViewer(null)} />
      ) : null}
      {camera && !camera.hold ? (
        <CameraPanel
          room={room}
          video={camera.video}
          take={camera.take}
          note={camera.note}
          onClose={() => setCamera(null)}
        />
      ) : null}
    </Screen>
  )
}
