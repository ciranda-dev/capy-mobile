import { useCallback, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, BackHandler, View } from 'react-native'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { useTheme } from '../../theme/theme'
import { T } from '../../ui'
import { t } from '../../i18n'
import { roomTitle, useRoom } from '../../store/rooms'
import * as session from './state/session'
import {
  effectPicked,
  flipCamera,
  holdToTalk,
  mediaState,
  shareSupport,
  stopShare,
  toggleCamera,
  toggleMute
} from './state/callMedia'
import { peopleIn, othersIn, signal as callsSignal, callIdOf } from './state/calls'
import * as deckState from './state/deck'
import { stage } from './parts/colors'
import { Stage, type Frames } from './parts/Stage'
import { Floats } from './parts/Floats'
import { ActionSheet } from './parts/ActionSheet'
import { callPeople, labelOf, type Person } from './parts/people'
import { Panel, tabShown } from './panel/Panel'
import { messagesWaiting } from './panel/MessagesTab'
import { ShareRow } from './parts/ShareRow'
import { forget, onStage, sharesOf } from './state/shares'
import * as canvas from './state/canvas'
import * as perf from '../../lib/perf'
import * as background from '../../media/background'
import { BackgroundSheet } from './parts/BackgroundSheet'
import { Header } from './parts/CallHeader'
import { Bar } from './parts/CallBar'
import { AloneNote, CallNote, Captions, MarkHint, MarkLine, PoorNote } from './parts/StageNotes'
import { LeaveSheet, MarkSheet, Reactions, ShareSheet } from './parts/CallSheets'
import {
  backLine,
  moreActions,
  ownerActions,
  routeActions,
  type Sheetname
} from './parts/callActions'

const { state } = session

export function Call({ route }: { route: { params?: { roomId?: string } } }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  session.useSession()
  callsSignal.use()
  deckState.signal.use()
  const roomId = state.roomId
  const room = useRoom(roomId || route.params?.roomId || null)
  const [sheet, setSheet] = useState<Sheetname>(null)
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
  const pick = background.usePick()
  const [stageTop, setStageTop] = useState(0)
  const [marked, setMarked] = useState<{ kind: 'decision' | 'task'; at: number } | null>(null)
  canvas.signal.use()
  const callId = callIdOf(roomId)
  useEffect(() => perf.mark('call on screen'), [])
  perf.count('render', 'Call', 0)
  useEffect(() => {
    if (roomId && callId && !room?.secure) canvas.watch(roomId, callId)
  }, [roomId, callId, room?.secure])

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
  const back = mediaState.back
  const backAt = back ? mediaState.backAt : 0
  useEffect(() => {
    if (!backAt || !back) return
    AccessibilityInfo.announceForAccessibility(backLine(back))
  }, [backAt, back])

  if (!roomId) {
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
  const tab = tabShown(secure)
  const next = !panel && messagesWaiting() ? 'messages' : tab
  const deck = deckState.deckNow()
  const presenting = deck ? deckState.presenterOf(roomId, deck.view.by, deck.view.mine) : null
  const owner = session.amOwner(roomId)
  const audioOnly = mediaState.audioOnly

  const onTile = (person: Person) => {
    if (people.length > 1) session.setPin(person.tile)
  }
  const onTileLong = (person: Person) => {
    if (person.me || person.device || !session.runsFor(person.key)) return
    setOwned(person)
    setSheet('owner')
  }

  return (
    <View style={{ flex: 1, backgroundColor: stage.bg, paddingTop: insets.top }}>
      <StatusBar style='light' />
      <Header
        roomName={(room && roomTitle(room)) || t('Room')}
        video={video}
        audioOnly={audioOnly}
        count={Math.max(1, peopleIn(roomId).length)}
        line={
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
        onStopShare={stopShare}
      />
      <CallNote roomId={roomId} />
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
      <Bar
        muted={!mediaState.ready || mediaState.muted}
        holding={mediaState.holding}
        camera={mediaState.camera}
        audioOnly={audioOnly}
        hand={session.myHand()}
        onMic={toggleMute}
        onTalk={holdToTalk}
        onCamera={toggleCamera}
        onFlip={flipCamera}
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
          audioOnly,
          support: shareSupport(),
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
      <BackgroundSheet
        visible={sheet === 'background'}
        onClose={() => setSheet(null)}
        camera={mediaState.camera}
        secure={secure}
        onPick={effectPicked}
      />
    </View>
  )
}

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
