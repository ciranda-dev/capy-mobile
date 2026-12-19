// C3/C4: in the call (desktop renderer/js/views/call.js draw). The header says what the call is
// (Voice call / Video call), the room, the call's own clock, how many are in it and how it's
// protected; the stage holds everyone's tile; captions sit over the bar; the bar is Mic · Camera
// (its caret flips) · Sound · Reactions · More · Leave, and it stays at the foot whatever is up
// (0.0.3 item 13). The panel button pulls the panel up as a card between a shrunken stage and the
// bar (C5/C6). The chevron, or the system's back, goes to the room's messages while the call goes
// on (C7).
import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  AccessibilityInfo,
  BackHandler,
  Platform,
  Pressable,
  View,
  useWindowDimensions
} from 'react-native'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { useTheme } from '../../theme/theme'
import { AiNotice, Button, Chip, ConfirmSheet, Icon, Input, Sheet, Strip, T } from '../../ui'
import { t, rtl } from '../../i18n'
import { useRoom } from '../../store/rooms'
import { fonts } from '../../theme/tokens'
import * as session from './state/session'
import { peopleIn, othersIn, signal as callsSignal, nameOf, callIdOf } from './state/calls'
import * as deckState from './state/deck'
import { clock } from './lib/clock'
import { REACTIONS } from './lib/reactions'
import { whyOf } from './lib/connection'
import { stage } from './parts/colors'
import { CallButton } from './parts/CallButton'
import { Stage, type Frames } from './parts/Stage'
import { Floats } from './parts/Floats'
import { ActionSheet, type Action } from './parts/ActionSheet'
import { Fit } from './parts/Fit'
import { Signal } from './parts/Signal'
import { callPeople, labelOf, type Person } from './parts/people'
import { Panel, iconOfTab, labelOfTab, tabShown } from './panel/Panel'
import { messagesWaiting } from './panel/MessagesTab'
import { hasActivity } from './state/polls'
import type { Route } from './media'
import * as settings from '../../store/settings'
import { get as getPref, set as setPref } from '../settings/prefs'
import { TEXT, fitsLimit } from '../../lib/limits'
import { ShareRow } from './parts/ShareRow'
import { forget, onStage, sharesOf } from './state/shares'
import * as canvas from './state/canvas'
import { CapyLogo } from '../../ui/Capy'
import { timeOf } from '../../store/format'
import * as perf from '../../lib/perf'
import { Translated, useAnyTranslated } from '../../ai/captions'
import * as background from '../../media/background'
import { BackgroundSheet } from './parts/BackgroundSheet'

const { state, mediaState, tickSignal } = session

type Sheetname =
  | null
  | 'more'
  | 'route'
  | 'leave'
  | 'react'
  | 'owner'
  | 'decision'
  | 'task'
  | 'share'
  | 'background'

export function Call({ route }: { route: { params?: { roomId?: string } } }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  session.useSession()
  callsSignal.use()
  deckState.signal.use()
  const roomId = state.roomId
  const room = useRoom(roomId || route.params?.roomId || null)
  const [sheet, setSheet] = useState<Sheetname>(null)
  // the header's and the bar's handlers, the same functions every render (both are memos)
  const sheets = useRef({
    route: () => setSheet('route'),
    react: () => setSheet('react'),
    more: () => setSheet('more'),
    leave: () => setSheet('leave'),
    openPanel: () => session.openPanel(),
    openMessages: () => session.openPanel('messages'),
    closePanel: () => session.closePanel()
  }).current
  const [owned, setOwned] = useState<Person | null>(null)
  const frames = useRef<Frames>(new Map()).current
  // More's Background row says the pick (1.0.20)
  const pick = background.usePick()
  const [stageTop, setStageTop] = useState(0)
  // the line above the bar after a mark (M9·g): what was marked, once the worker kept it
  const [marked, setMarked] = useState<{ kind: 'decision' | 'task'; at: number } | null>(null)
  canvas.signal.use()
  const callId = callIdOf(roomId)
  useEffect(() => perf.mark('call on screen'), [])
  perf.count('render', 'Call', 0)
  // the call's canvas, followed view only (M9·c): its board is the call's id
  useEffect(() => {
    if (roomId && callId && !room?.secure) canvas.watch(roomId, callId)
  }, [roomId, callId, room?.secure])

  // C3 is up, or not (C7 shows the call over the room)
  useFocusEffect(
    useCallback(() => {
      session.setShown(true)
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        session.minimize()
        return true
      })
      return () => {
        sub.remove()
        session.setShown(false)
      }
    }, [])
  )
  // 0.0.11: "Back on speaker" is said once to VoiceOver and TalkBack (handset-mode.md §5)
  const back = mediaState.back
  const backAt = back ? mediaState.backAt : 0
  useEffect(() => {
    if (!backAt || !back) return
    AccessibilityInfo.announceForAccessibility(backLine(back))
  }, [backAt, back])

  if (!roomId) {
    // The call ended (or was never joined) while this screen was up: nothing to show, and back
    return <Gone />
  }

  const secure = !!room?.secure
  const people = callPeople(roomId)
  const shares = secure ? [] : sharesOf(roomId, people)
  const shown = onStage(shares, state.pinned)
  forget(new Set(shares.map((share) => share.key)))
  const place = people.find((person) => person.me)?.place ?? null
  const others = othersIn(roomId)
  const video = people.some((person) => person.video)
  const panel = state.panelOpen
  // the tab the panel button opens: the one you had, or Messages while it's shut and a message
  // waits (desktop paintPanelButton)
  const tab = tabShown(secure)
  const next = !panel && messagesWaiting() ? 'messages' : tab
  const deck = deckState.deckNow()
  const presenting = deck ? deckState.presenterOf(roomId, deck.view.by, deck.view.mine) : null
  const owner = session.amOwner(roomId)

  const onTile = (person: Person) => {
    if (people.length > 1) session.setPin(person.tile)
  }
  const onTileLong = (person: Person) => {
    // your other device is you: nobody mutes or takes you out from here (15.16)
    if (person.me || person.device || !session.runsFor(person.key)) return
    setOwned(person)
    setSheet('owner')
  }

  return (
    <View style={{ flex: 1, backgroundColor: stage.bg, paddingTop: insets.top }}>
      <StatusBar style='light' />
      <Header
        roomName={room?.name || t('Room')}
        video={video}
        count={Math.max(1, peopleIn(roomId).length)}
        line={
          // 0.0.11: the phone came away from the ear, for 2 s (handset mode)
          mediaState.back
            ? backLine(mediaState.back)
            : deck?.view.mine
              ? t('You’re presenting · {file}', { file: deck.view.name })
              : presenting
                ? t('{name} is presenting', { name: presenting })
                : secure
                  ? t('Secure · ephemeral · {count} max', { count: room?.secure?.capacity ?? 2 })
                  : routeLine(people)
        }
        panelOpen={panel}
        tab={panel ? tab : next}
        onPanel={panel ? sheets.closePanel : next === tab ? sheets.openPanel : sheets.openMessages}
        onMinimize={session.minimize}
      />
      <ShareRow
        roomId={roomId}
        shares={shares}
        lit={shown?.key ?? null}
        place={place}
        sharing={mediaState.sharing === 'on'}
        onPick={session.showOnStage}
        onLower={() => session.setHand(false)}
        onStopShare={session.stopShare}
      />
      <PoorNote people={people} />
      <View
        style={{ flex: panel ? 0 : 1, minHeight: 0 }}
        onLayout={(event) => setStageTop(event.nativeEvent.layout.y)}
      >
        {people.length === 1 && !panel ? <AloneNote roomId={roomId} /> : null}
        <Stage
          roomId={roomId}
          people={people}
          compact={panel}
          pinned={state.pinned}
          share={shown}
          onMinimize={() => session.showOnStage('grid')}
          onTile={onTile}
          onTileLong={onTileLong}
          frames={frames}
        />
      </View>
      {panel ? (
        <Panel roomId={roomId} secure={secure} />
      ) : (
        <>
          <Captions roomId={roomId} />
          {!secure ? <MarkHint /> : null}
          <MarkLine marked={marked} onDone={() => setMarked(null)} />
        </>
      )}
      {/* the bar stays under everything, panel open or shut (0.0.3 item 13): mic, camera and
          Leave are never out of reach, whatever tab is up */}
      <Bar
        muted={!mediaState.ready || mediaState.muted}
        camera={mediaState.camera}
        hand={session.myHand()}
        onMic={session.toggleMute}
        onCamera={session.toggleCamera}
        onFlip={session.flipCamera}
        onRoute={sheets.route}
        onReact={sheets.react}
        onMore={sheets.more}
        onLeave={sheets.leave}
      />
      <View style={{ height: Math.max(insets.bottom, 8) }} />
      <Floats floats={state.floats} frames={frames} stageTop={stageTop} />
      <Reactions
        visible={sheet === 'react'}
        hand={session.myHand()}
        onClose={() => setSheet(null)}
      />
      <ActionSheet
        visible={sheet === 'more'}
        onClose={() => setSheet(null)}
        actions={moreActions({
          secure,
          owner,
          others: others.length,
          role: room ? myRoleWord(room) : null,
          setSheet,
          sharing: mediaState.sharing,
          support: session.shareSupport(),
          backdrop: background.supported() ? t(background.labelOf(pick)) : null,
          pdf: deckState.canPresent() ? (deckState.presenting() ? 'on' : 'off') : null
        })}
      >
        {!secure ? (
          <T
            size={13.5}
            color={theme.text2}
            lineHeight={19}
            style={{ paddingHorizontal: 4, paddingBottom: 6 }}
          >
            {t(
              'Mark a decision or a task at this moment of the call. They go to the room’s Decisions and Tasks.'
            )}
          </T>
        ) : null}
      </ActionSheet>
      <ActionSheet
        visible={sheet === 'route'}
        onClose={() => setSheet(null)}
        title={t('Sound')}
        actions={routeActions()}
      />
      <ActionSheet
        visible={sheet === 'owner' && !!owned}
        onClose={() => setSheet(null)}
        title={owned ? labelOf(owned) : undefined}
        actions={owned ? ownerActions(owned) : []}
      />
      <LeaveSheet
        visible={sheet === 'leave'}
        onClose={() => setSheet(null)}
        secure={secure}
        role={owner && others.length > 0 ? (room ? myRoleWord(room) : null) : null}
      />
      <MarkSheet
        kind={sheet === 'decision' || sheet === 'task' ? sheet : null}
        onClose={() => setSheet(null)}
        onMarked={(kind, at) => setMarked({ kind, at })}
      />
      <ShareSheet visible={sheet === 'share' && !secure} onClose={() => setSheet(null)} />
      {/* 1.0.20: Background, from More; your tile above shows the pick. A secure room's has no
          "Add your picture…" (nothing new comes into one; Settings is where it's added) */}
      <BackgroundSheet
        visible={sheet === 'background'}
        onClose={() => setSheet(null)}
        camera={mediaState.camera}
        secure={secure}
        onPick={session.effectPicked}
      />
    </View>
  )
}

// How the call's links go, from what this phone measures of each (P42): peer to peer only while
// none is relayed
function routeLine(people: Person[]) {
  const others = people.filter((person) => !person.me && person.quality)
  const relayed = others.filter((person) => person.quality?.relayed === true).length
  if (relayed === 0) return t('end-to-end encrypted, peer to peer')
  return relayed === others.length
    ? t('end-to-end encrypted, through a relay')
    : t('end-to-end encrypted, some of it through a relay')
}

function Gone() {
  const navigation = useNavigation()
  useEffect(() => {
    const timer = setTimeout(() => {
      if (navigation.canGoBack()) navigation.goBack()
    }, 300)
    return () => clearTimeout(timer)
  }, [navigation])
  return <View style={{ flex: 1, backgroundColor: stage.bg }} />
}

function myRoleWord(room: any) {
  for (const person of room.members.values()) {
    if (person.me && person.role === 'owner') return t('you’re the owner')
    if (person.me && person.role === 'admin') return t('you’re an admin')
  }
  return null
}

// ---- The header (mobile.css .callhead)

// Drawn again only when what it shows changed (a memo: the call's screen redraws often)
const Header = memo(function Header({
  roomName,
  video,
  count,
  line,
  panelOpen,
  tab,
  onPanel,
  onMinimize
}: {
  roomName: string
  video: boolean
  count: number
  line: string
  panelOpen: boolean
  tab: session.PanelTab // what the panel shows (open) or the button opens (shut)
  onPanel: () => void
  onMinimize: () => void
}) {
  perf.count('render', 'Header', 0)
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingTop: 4,
        paddingBottom: 8,
        paddingHorizontal: 16
      }}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Back to the room')}
        onPress={onMinimize}
        hitSlop={10}
        style={{
          width: 28,
          height: 40,
          alignItems: 'center',
          justifyContent: 'center',
          marginStart: -6
        }}
      >
        <Icon name='chev-d' color={stage.text} />
      </Pressable>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 5,
          paddingHorizontal: 11,
          borderRadius: 999,
          backgroundColor: theme.successSoft,
          borderWidth: 1,
          borderColor: theme.successBorder
        }}
      >
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.success }} />
        <Fit
          shown={video ? t('Video call') : t('Voice call')}
          variants={[t('Video call'), t('Voice call')]}
          size={13}
          weight={600}
          color={theme.success}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={17} weight={700} color={stage.text} numberOfLines={1} accessibilityRole='header'>
          {roomName}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <CallClock />
          <T size={12.5} color={stage.sub} numberOfLines={1} style={{ flex: 1 }}>
            {' · ' + t('{count} in call', { count }) + ' · ' + line}
          </T>
        </View>
      </View>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={
          panelOpen
            ? t('Close the panel: {tab}', { tab: labelOfTab(tab) })
            : t('Open the panel: {tab}', { tab: labelOfTab(tab) })
        }
        accessibilityState={{ expanded: panelOpen }}
        onPress={onPanel}
        style={{
          width: 40,
          height: 40,
          borderRadius: theme.android ? 20 : 12,
          backgroundColor: panelOpen ? theme.surfaceSelected : stage.button,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        {/* the icon of the tab it opens (0.0.4: two figures, whatever it opened); a list, a
            speech bubble and the transcript's lines start at the side the text starts */}
        <View
          style={
            rtl && (tab === 'agenda' || tab === 'messages' || tab === 'transcript')
              ? { transform: [{ scaleX: -1 }] }
              : undefined
          }
        >
          <Icon name={iconOfTab(tab)} size={22} color={panelOpen ? theme.accent : stage.text} />
        </View>
        <PanelDot />
      </Pressable>
    </View>
  )
})

// The call's clock, ticking on its own so nothing else redraws each second
export function CallClock({ size = 12.5, color = stage.sub }: { size?: number; color?: string }) {
  useSyncExternalStore(tickSignal.subscribe, tickSignal.revision)
  const text = clock(Date.now() - session.callStart())
  return (
    <T size={size} mono color={color} style={{ fontFamily: fonts.mono500 }}>
      {text}
    </T>
  )
}

// A message or a poll waiting while the panel is shut: a dot on its button
function PanelDot() {
  const theme = useTheme()
  if (!messagesWaiting() && !hasActivity()) return null
  return (
    <View
      style={{
        position: 'absolute',
        top: 7,
        end: 7,
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: theme.accent
      }}
    />
  )
}

// ---- Notes over the stage

// 10.18: a connection that is poor, and what can be done about it (desktop poorNote): yours, or
// someone else's; your camera is what eats the link, so it can be turned off. Nothing is sent
function PoorNote({ people }: { people: Person[] }) {
  const theme = useTheme()
  const mine = people.find((person) => person.me)
  const other = people.find((person) => !person.me && person.quality?.level === 'poor')
  const poor = mine?.quality?.level === 'poor' ? mine : other
  if (!poor) return null
  const why = whyOf(poor.quality)
  return (
    <Strip kind='warn' style={{ marginHorizontal: 12, marginBottom: 6 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Signal level='poor' />
        <View style={{ flex: 1 }}>
          <T size={13} color={theme.warning}>
            <T size={13} weight={700} color={theme.warning}>
              {poor.me
                ? t('Your connection is poor')
                : t('{name}’s connection is poor', { name: labelOf(poor) })}
            </T>
            {why ? '. ' + why : ''}
          </T>
        </View>
        {mediaState.camera ? (
          <Button
            small
            kind='ghost'
            label={t('Turn off my camera')}
            onPress={session.toggleCamera}
          />
        ) : null}
      </View>
    </Strip>
  )
}

// You alone in the call: calling the room, nobody picked up, or everyone else left (aloneNote)
function AloneNote({ roomId }: { roomId: string }) {
  const room = useRoom(roomId)
  let title: string | null = null
  let line: string
  if (!state.waiting) {
    line = t('Nobody else is in the call now. Copy the invite to bring people in.')
  } else if (state.rangOut) {
    title = t('Nobody picked up yet')
    line = t('You can stay. The room shows the call with a Join button until you hang up.')
  } else {
    title = room?.name ? t('Calling {room}…', { room: room.name }) : t('Calling the room…')
    const online = room
      ? [...room.members.values()].filter((person) => person.online && !person.me)
      : []
    if (online.length === 0) {
      line = t(
        'Nobody is connected to you right now. Whoever opens Capy while the call is on sees it.'
      )
    } else {
      // who can see the call, not who is rung: Do not disturb, a muted room or a late open rings
      // nobody (P35)
      const names = online.map((person) => person.name || t('Unnamed'))
      line =
        names.length <= 3
          ? t('{names} can see the call', { names: names.join(', ') })
          : t('{names} and {count} more can see the call', {
              names: names.slice(0, 2).join(', '),
              count: names.length - 2
            })
    }
  }
  return (
    <View
      style={{ paddingHorizontal: 24, paddingTop: 4, paddingBottom: 4, alignItems: 'center' }}
      accessibilityLiveRegion='polite'
    >
      {title ? (
        <T size={15} weight={700} color={stage.text} align='center'>
          {title}
        </T>
      ) : null}
      <T size={13} color={stage.sub} align='center'>
        {line}
      </T>
    </View>
  )
}

// Captions (8.3): each sentence over the bar, one line per speaker, the newest at the bottom
function Captions({ roomId }: { roomId: string }) {
  const lines = [...state.captions.values()].sort((a, b) => a.at - b.at).slice(-2)
  const translated = useAnyTranslated(lines.map((line) => latest(line.text)))
  if (!session.captionsOn()) return null
  return (
    <View
      style={{ marginHorizontal: 12, marginBottom: 6, gap: 4 }}
      accessibilityLiveRegion='polite'
    >
      {lines.length === 0 ? (
        <View
          style={{
            paddingVertical: 8,
            paddingHorizontal: 12,
            borderRadius: 12,
            backgroundColor: stage.captionBg
          }}
        >
          <T size={13} color={stage.sub} align='center'>
            {t('Captions follow each sentence, a moment after it’s said')}
          </T>
        </View>
      ) : (
        lines.map((line) => (
          <View
            key={line.key}
            style={{
              paddingVertical: 8,
              paddingHorizontal: 12,
              borderRadius: 12,
              backgroundColor: stage.captionBg
            }}
          >
            <T size={14} color='#ffffff' align='center' style={{ writingDirection: 'auto' } as any}>
              {nameOf(roomId, line.key) + ': '}
              <Translated text={latest(line.text)} />
            </T>
          </View>
        ))
      )}
      {translated ? (
        <View
          style={{
            alignSelf: 'center',
            paddingVertical: 4,
            paddingHorizontal: 10,
            borderRadius: 12,
            backgroundColor: stage.captionBg
          }}
        >
          <AiNotice size={12} color={stage.sub} align='center' />
        </View>
      ) : null}
    </View>
  )
}

function latest(text: string) {
  const MAX = 140
  if (text.length <= MAX) return text
  const end = text.slice(-MAX)
  return '…' + end.slice(end.indexOf(' ') + 1)
}

// ---- The bar (mobile.css .callbar): six, pinned in place

// Drawn again only when what it shows changed (a memo: the call's screen redraws often)
const Bar = memo(function Bar({
  muted,
  camera,
  hand,
  onMic,
  onCamera,
  onFlip,
  onRoute,
  onReact,
  onMore,
  onLeave
}: {
  muted: boolean
  camera: boolean
  hand: boolean
  onMic: () => void
  onCamera: () => void
  onFlip: () => void
  onRoute: () => void
  onReact: () => void
  onMore: () => void
  onLeave: () => void
}) {
  perf.count('render', 'Bar', 0)
  // six in one row, whatever the phone's width (M9: the bar's circles fill it; Leave is wider)
  const { width } = useWindowDimensions()
  const size = Math.max(40, Math.min(56, Math.floor((width - 24 - 5 * 8) / 6.19)))
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'center',
        gap: 8,
        paddingTop: 10,
        paddingHorizontal: 12,
        paddingBottom: 8
      }}
    >
      <CallButton
        size={size}
        icon={muted ? 'mic-off' : 'mic'}
        kind={muted ? 'off' : undefined}
        label={muted ? t('Unmute') : t('Mute')}
        onPress={onMic}
      />
      <CallButton
        size={size}
        icon={camera ? 'video' : 'video-off'}
        kind={camera ? undefined : 'off'}
        label={camera ? t('Turn off camera') : t('Turn on camera')}
        onPress={onCamera}
        caret={camera ? 'flip' : undefined}
        onCaret={onFlip}
        caretLabel={t('Switch camera')}
      />
      <CallButton size={size} icon='speaker' label={t('Sound')} onPress={onRoute} />
      <CallButton
        size={size}
        icon={hand ? 'hand' : 'smile'}
        kind={hand ? 'on' : undefined}
        label={hand ? t('Reactions (your hand is up)') : t('Reactions and raise hand')}
        onPress={onReact}
      />
      <CallButton size={size} icon='more' label={t('More in the call')} onPress={onMore} />
      <CallButton
        size={size}
        icon='hangup'
        kind='leave'
        label={t('Leave call')}
        onPress={onLeave}
      />
    </View>
  )
})

// More (the phone's M9·e): Mark a decision and Mark a task first, with their line (the bar's six
// circles fill the width, so they live here), then your screen and (0.0.11) a PDF to present
// where this phone's worker reads one, then Polls, Captions, Background (1.0.20: blur or a
// picture behind you, in a secure room's More too, since it only hides more; absent where this
// phone can't run it) and keeping the call on in the background, and End call for everyone apart
// (its owner or an admin). Raise hand is Reactions'. The Camera's caret stays Flip
function moreActions({
  secure,
  owner,
  others,
  role,
  setSheet,
  sharing,
  support,
  backdrop,
  pdf
}: {
  secure: boolean
  owner: boolean
  others: number
  role: string | null
  setSheet: (name: Sheetname) => void
  sharing: 'off' | 'pending' | 'on'
  support: 'yes' | 'no' | 'none'
  backdrop: string | null // what Background is now, or null where this phone can't run it
  pdf: 'on' | 'off' | null // presenting a PDF now, or not; null where this phone can't
}): Action[] {
  const actions: Action[] = []
  if (!secure) {
    actions.push(
      {
        label: t('Mark a decision'),
        icon: 'flag',
        hint: t('In a call, at this moment'),
        run: () => setTimeout(() => setSheet('decision'), 350)
      },
      {
        label: t('Mark a task'),
        icon: 'tasks',
        hint: t('In a call, at this moment'),
        run: () => setTimeout(() => setSheet('task'), 350)
      }
    )
    // 0.0.4 item 6: your screen, never in a secure room; a build before it has no row
    if (support !== 'none') actions.push(shareAction(sharing, support, setSheet))
    // 0.0.11: a PDF, page by page (11.18), where this phone's worker reads one (an iPhone's
    // doesn't: its Bare has no WebAssembly); the system's document picker opens once More is gone
    if (pdf !== null) {
      actions.push(
        pdf === 'on'
          ? { label: t('Stop presenting the PDF'), icon: 'doc', run: deckState.stop }
          : {
              label: t('Present a PDF'),
              icon: 'doc',
              hint: t('Its pages, to everyone in the call. The file stays on this phone'),
              run: () => {
                deckState.present()
              }
            }
      )
    }
    actions.push(
      { label: t('Polls'), icon: 'layers', run: () => session.openPanel('polls') },
      {
        label: t('Captions'),
        icon: 'doc',
        toggle: session.captionsOn(),
        run: () => session.setCaptions(!session.captionsOn())
      }
    )
  }
  // its sheet opens once More's is gone (MenuSheet runs a row after its sheet closed, present.ts)
  if (backdrop !== null) {
    actions.push({
      label: t('Background'),
      icon: 'backdrop',
      hint: backdrop,
      run: () => setSheet('background')
    })
  }
  actions.push({
    label: t('Keep the call on in the background'),
    icon: 'speaker',
    toggle: getPref('keepCallInBackground') !== false,
    run: () => setPref('keepCallInBackground', getPref('keepCallInBackground') === false)
  })
  if (owner && others > 0) {
    actions.push({
      label: secure ? t('End call and erase the room') : t('End call for everyone'),
      icon: 'hangup',
      hint: role ?? undefined,
      danger: true,
      run: session.endForEveryone
    })
  }
  return actions
}

// Share your screen (More): Capy's sheet first, then the phone's own; while it's on, Stop at once
function shareAction(
  sharing: 'off' | 'pending' | 'on',
  support: 'yes' | 'no',
  setSheet: (name: Sheetname) => void
): Action {
  if (sharing === 'on') {
    return {
      label: t('Stop sharing your screen'),
      icon: 'monitor',
      hint: t('Everyone in the call sees your screen'),
      run: session.stopShare
    }
  }
  if (support === 'no') {
    return {
      label: t('Share your screen'),
      icon: 'monitor',
      hint: t('Not available on this phone'),
      disabled: true,
      run: () => {}
    }
  }
  return {
    label: t('Share your screen'),
    icon: 'monitor',
    hint: sharing === 'pending' ? t('Starting…') : t('Your screen, to everyone in the call'),
    disabled: sharing === 'pending',
    run: () => setTimeout(() => setSheet('share'), 350)
  }
}

// Before the phone's own sheet (iOS's broadcast, Android's consent): what sharing does. Continue
// hands over to the phone, once this sheet is gone
function ShareSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <ConfirmSheet
      visible={visible}
      title={t('Share your screen?')}
      body={[
        t(
          'Everyone in the call sees your phone’s screen until you stop or leave the call. No sound is shared.'
        ),
        Platform.OS === 'ios'
          ? t('iOS asks next: tap Start Broadcast. Sharing begins after its countdown.')
          : t('Android asks you to confirm next.')
      ]}
      warning={t('Everything on your screen is shared: other apps and their notifications too.')}
      foot={t(
        'While you share, Capy’s privacy screen stays on: room names and previews are hidden in your list.'
      )}
      confirmLabel={t('Continue')}
      onConfirm={() => {
        onClose()
        setTimeout(() => session.startShare(), 400)
      }}
      onClose={onClose}
    />
  )
}

const ROUTE_WORDS: Record<Route, () => string> = {
  earpiece: () => t('Phone'),
  speaker: () => t('Speaker'),
  bluetooth: () => t('Bluetooth'),
  wired: () => t('Headphones')
}
const ROUTE_ICONS: Record<Route, string> = {
  earpiece: 'device',
  speaker: 'speaker',
  bluetooth: 'bt',
  wired: 'ear'
}

function routeActions(): Action[] {
  const routes = mediaState.routes.length ? mediaState.routes : []
  // with no route known, none is said to be in use (P16)
  if (routes.length === 0) return []
  return routes.map((route) => ({
    label: ROUTE_WORDS[route](),
    icon: ROUTE_ICONS[route],
    checked: mediaState.route === route,
    run: () => {
      session.setRoute(route)
    }
  }))
}

export function routeWord(route: Route) {
  return ROUTE_WORDS[route]()
}

// 0.0.11, handset mode (handset-mode.md §2c): where the sound went back to as the phone came away
// from the ear. Whole sentences, not "Back on {route}": Portuguese, Spanish and Arabic bend the
// words around the route's own (ao alto-falante, aos fones). Never the earpiece: nothing is said
// when the sound didn't move
const BACK_LINES: Record<Exclude<Route, 'earpiece'>, () => string> = {
  speaker: () => t('Back on speaker'),
  wired: () => t('Back on headphones'),
  bluetooth: () => t('Back on Bluetooth')
}

function backLine(route: Route) {
  return route === 'earpiece' ? '' : BACK_LINES[route]()
}

function ownerActions(person: Person): Action[] {
  const name = labelOf(person)
  const actions: Action[] = [
    { label: t('Mute'), icon: 'mic-off', run: () => session.control(person.key, 'mute') }
  ]
  if (person.place) {
    actions.push({
      label: t('Lower hand'),
      icon: 'hand',
      run: () => session.control(person.key, 'lower')
    })
  }
  actions.push({
    label: t('Remove from call'),
    icon: 'logout',
    danger: true,
    hint: undefined,
    run: () => session.control(person.key, 'remove')
  })
  return actions.map((action) => ({ ...action, label: action.label || name }))
}

// ---- Reactions: the bar above the buttons, seven and Raise hand (desktop openReactions)

function Reactions({
  visible,
  hand,
  onClose
}: {
  visible: boolean
  hand: boolean
  onClose: () => void
}) {
  const theme = useTheme()
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View
        style={{ flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 12 }}
        accessibilityRole='menu'
      >
        {REACTIONS.map(([emoji, name]) => (
          <Pressable
            key={emoji}
            accessibilityRole='menuitem'
            accessibilityLabel={t('React with {reaction}', { reaction: name().toLowerCase() })}
            onPress={() => {
              session.react(emoji)
            }}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? theme.accentSoft : 'transparent'
            })}
          >
            <T size={28} lineHeight={34}>
              {emoji}
            </T>
          </Pressable>
        ))}
      </View>
      <Button
        icon='hand'
        kind={hand ? 'primary' : 'default'}
        label={hand ? t('Lower hand') : t('Raise hand')}
        onPress={() => {
          session.setHand(!hand)
          onClose()
        }}
        wide
      />
    </Sheet>
  )
}

// ---- C8: leaving (Leave's menu as a sheet)

function LeaveSheet({
  visible,
  onClose,
  secure,
  role
}: {
  visible: boolean
  onClose: () => void
  secure: boolean
  role: string | null
}) {
  const theme = useTheme()
  return (
    <Sheet visible={visible} onClose={onClose}>
      <T
        size={18}
        weight={700}
        style={{ paddingHorizontal: 4, paddingBottom: 8 }}
        accessibilityRole='header'
      >
        {t('Leave the call?')}
      </T>
      <T size={13} muted style={{ marginHorizontal: 4, marginBottom: 10 }}>
        {secure
          ? t('The call goes on without you.')
          : t(
              'The call goes on without you. Its notes show up in the room when it ends: a computer in the call that has a notes model writes the minutes.'
            )}
      </T>
      <Button
        kind='hangup'
        wide
        label={t('Leave')}
        onPress={() => {
          onClose()
          session.leave()
        }}
      />
      {role ? (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={
            (secure ? t('End call and erase the room') : t('End call for everyone')) + ', ' + role
          }
          onPress={() => {
            onClose()
            session.endForEveryone()
          }}
          style={({ pressed }) => ({
            marginTop: 8,
            minHeight: 48,
            borderRadius: theme.android ? 999 : 14,
            borderWidth: 1,
            borderColor: theme.borderStrong,
            backgroundColor: pressed ? theme.rowPressed : theme.surface2,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10
          })}
        >
          <T size={16} weight={600} color={theme.danger}>
            {secure ? t('End call and erase the room') : t('End call for everyone')}
          </T>
          <T size={12} muted>
            {role}
          </T>
        </Pressable>
      ) : null}
      <Button kind='quiet' wide label={t('Stay')} onPress={onClose} style={{ marginTop: 4 }} />
    </Sheet>
  )
}

// ---- Decision and Task (11.8; the phone's M9·f): the moment taken when the sheet opens
// (call/marks.js), an optional line held to its limit (16w), Cancel quiet · Mark decision

function MarkSheet({
  kind,
  onClose,
  onMarked
}: {
  kind: 'decision' | 'task' | null
  onClose: () => void
  onMarked: (kind: 'decision' | 'task', at: number) => void
}) {
  const theme = useTheme()
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const at = useRef(0)
  useEffect(() => {
    if (kind) {
      at.current = session.callMoment()
      setText('')
      setProblem('')
    }
  }, [kind])
  const decision = kind === 'decision'
  const limit = decision ? TEXT.decision : TEXT.taskTitle
  const fits = fitsLimit(text, limit)
  const submit = () => {
    if (!kind || !fits) return
    const words = text.trim()
    const moment = at.current
    const now = kind
    session
      .mark(now, decision ? words : words || t('Task at {time}', { time: clock(moment) }), moment)
      .then(() => onMarked(now, Date.now()))
      .catch((err) => setProblem(t(String(err?.message || 'Something went wrong. Try again.'))))
    onClose()
  }
  return (
    <Sheet visible={!!kind} onClose={onClose}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'baseline',
          gap: 8,
          paddingHorizontal: 4,
          paddingBottom: 10
        }}
      >
        <T size={20} weight={700} style={{ flex: 1 }} accessibilityRole='header'>
          {decision ? t('Decision') : t('Task')}
        </T>
        <T size={13} mono muted>
          {t('at {time}', { time: clock(at.current) })}
        </T>
      </View>
      <Input
        value={text}
        onChangeText={setText}
        autoFocus
        limit={limit}
        placeholder={
          decision ? t('What was decided? (optional)') : t('What needs doing? (optional)')
        }
        accessibilityLabel={decision ? t('Decision') : t('Task')}
        onSubmitEditing={submit}
        returnKeyType='done'
      />
      <T size={13.5} color={theme.text2} style={{ marginHorizontal: 4, marginTop: 4 }}>
        {problem ||
          (decision
            ? t('Everyone in the room sees it in Decisions, with this moment of the call.')
            : t('It joins the room’s Tasks, with this moment of the call.'))}
      </T>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <Button label={t('Cancel')} kind='quiet' onPress={onClose} style={{ flex: 1 }} shrink />
        <Button
          kind='primary'
          label={decision ? t('Mark decision') : t('Mark task')}
          disabled={!fits}
          onPress={submit}
          style={{ flex: 1 }}
          shrink
        />
      </View>
    </Sheet>
  )
}

// The line above the bar (M9·g): 36 px kept in every state, blank until a mark lands, then
// "Decision marked at 12:14 · It's in the room's Decisions." for a few seconds. A polite live region
function MarkLine({
  marked,
  onDone
}: {
  marked: { kind: 'decision' | 'task'; at: number } | null
  onDone: () => void
}) {
  const theme = useTheme()
  useEffect(() => {
    if (!marked) return
    const timer = setTimeout(onDone, 6000)
    return () => clearTimeout(timer)
  }, [marked, onDone])
  const time = marked ? timeOf(marked.at) : ''
  return (
    <View
      accessibilityLiveRegion='polite'
      style={{
        height: 36,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingHorizontal: 16
      }}
    >
      {marked ? (
        <>
          <Icon name='check' size={16} color={theme.success} />
          <T size={13} color={stage.sub} numberOfLines={1} style={{ flexShrink: 1 }}>
            <T size={13} weight={700} color={stage.text}>
              {marked.kind === 'decision'
                ? t('Decision marked at {time}', { time })
                : t('Task marked at {time}', { time })}
            </T>
            {' · ' +
              (marked.kind === 'decision'
                ? t('It’s in the room’s Decisions.')
                : t('It’s in the room’s Tasks.'))}
          </T>
        </>
      ) : null}
    </View>
  )
}

// The first call's hint (M9·h): where Decision and Task live, once on this phone, dismissed with
// Got it (a device setting); never a toast
function MarkHint() {
  const theme = useTheme()
  const [seen, setSeen] = useState(() => settings.get('markHintSeen') === true)
  if (seen) return null
  return (
    <View
      accessibilityRole='summary'
      style={{
        marginHorizontal: 12,
        marginBottom: 4,
        padding: 12,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: theme.accentBorder,
        backgroundColor: stage.tile,
        flexDirection: 'row',
        gap: 10,
        alignItems: 'flex-start'
      }}
    >
      <CapyLogo size={28} />
      <T size={13.5} color={stage.text} lineHeight={19} style={{ flex: 1 }}>
        {t(
          'Decided something, or someone took a task? More → Mark a decision or Mark a task keeps this moment of the call. Only once, for your first call.'
        )}
      </T>
      <Button
        small
        label={t('Got it')}
        onPress={() => {
          settings.set('markHintSeen', true)
          setSeen(true)
        }}
      />
    </View>
  )
}
