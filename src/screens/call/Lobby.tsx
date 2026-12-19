// C2 (and G6): before a call (desktop renderer/js/views/call/lobby.js): your camera's picture (flip
// it), your mic's level, "Your connection" with Test, a plain line and the Details of what was
// measured (12.9, 16v: the worker sends a few seconds of this phone's own call to the room's people
// online, or, before 1.0.12, pings the network's nodes), the sound route (a phone has one route,
// not three device menus; said once it is known), and "Transcribe my voice" as an opt-in with its
// cost named. Who is in the call, or "Start a call?" with what starting it does. A secure room's
// lobby has no transcript switch (a secure call has no transcript) and, since 1.0.12, no safety
// codes in its place, as on the desktop (6.3). Joining hands the open mic and
// camera to the call, so nothing opens twice; leaving the lobby any way closes them (13.8). A build
// with no call media says so, never that the mic failed. 1.0.20 (background-effects.md §8a): the
// preview's top start opens the Background sheet while the camera is on, the preview being what
// goes out (the effect drawn on it); a pill over it says what the effect is doing, and if it stops,
// the camera goes off with why, and comes back on without the effect.
import { useEffect, useRef, useState } from 'react'
import { BackHandler, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { useTheme } from '../../theme/theme'
import { Avatar, Button, Icon, T } from '../../ui'
import { t } from '../../i18n'
import * as bus from '../../worker/bus'
import { useMe } from '../../store/me'
import { useRoom } from '../../store/rooms'
import * as settings from '../../store/settings'
import { navigate } from '../../navigation'
import { LastTime, hasLastTime } from '../meetings'
import * as session from './state/session'
import { mineIn, othersIn, signal as callsSignal, who } from './state/calls'
import { media, type Facing, type Preview, type Route } from './media'
import {
  SHAPE,
  detailsOf,
  explainLobby,
  fromTest,
  levelOf,
  wordOf,
  type Reading
} from './lib/connection'
import { stage } from './parts/colors'
import { Signal } from './parts/Signal'
import { ActionSheet } from './parts/ActionSheet'
import { routeWord } from './Call'
import { AsrSwitch } from './parts/AsrSwitch'
import * as perf from '../../lib/perf'
import * as background from '../../media/background'
import { BackgroundSheet } from './parts/BackgroundSheet'
import { EffectPill } from './parts/EffectPill'

const { state } = session

const TEST_WAIT = 20000

export function Lobby({ route }: { route: { params?: { roomId?: string } } }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { me } = useMe()
  session.useSession()
  callsSignal.use()
  const lobby = state.lobby
  const roomId = lobby?.roomId || route.params?.roomId || ''
  const room = useRoom(roomId)
  const secure = !!room?.secure
  const [micOn, setMicOn] = useState(() => settings.get('joinWithMic') !== false)
  const [cameraOn, setCameraOn] = useState(
    () => lobby?.camera ?? settings.get('joinWithCamera') === true
  )
  const [facing, setFacing] = useState<Facing>('front')
  const [level, setLevel] = useState(0)
  const [failed, setFailed] = useState(false)
  // a build with no call media (src/media/index.ts): nothing opens, and the lobby says why
  const [unavailable] = useState(() => !media.available())
  // the sound's route, unknown until the phone says it: nothing is ticked before that
  const [routeNow, setRouteNow] = useState<Route | null>(null)
  const [routes, setRoutes] = useState<Route[]>([])
  const [routeSheet, setRouteSheet] = useState(false)
  const preview = useRef<Preview | null>(null)
  const handed = useRef(false)
  // 1.0.20: the Background sheet, and the effect's stop (the camera off, and why)
  const pick = background.usePick()
  const effect = background.useStatus()
  const [backdropSheet, setBackdropSheet] = useState(false)
  const [effectStopped, setEffectStopped] = useState(false)
  const effectSeen = useRef(effect)

  // The lobby's mic and camera: opened here, handed to the call, or closed when it goes
  useEffect(() => {
    let closed = false
    const offs: (() => void)[] = []
    perf.mark('lobby on screen')
    if (unavailable) return
    media
      .openPreview({ camera: cameraOn, facing })
      .then((opened) => {
        perf.mark('lobby preview open')
        if (closed) return opened.close()
        preview.current = opened
        setRouteNow(opened.route())
        setRoutes(opened.routes())
        offs.push(
          opened.onLevel((value) => setLevel(value)),
          opened.onRoute((now, all) => {
            setRouteNow(now)
            setRoutes(all)
          })
        )
      })
      .catch(() => {
        if (!closed) setFailed(true)
      })
    return () => {
      closed = true
      for (const off of offs) off()
      if (!handed.current) preview.current?.close()
      preview.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The effect stopped while the lobby's camera was on (it broke, fell behind, or the phone got
  // hot): fail closed, so nothing raw shows as if it were what goes out; the camera goes off and
  // the preview says why. A check that found this phone too slow sets Off by itself and says so in
  // the pill instead. Each state is read once: one said before the lobby opened is an older
  // camera's, and a stop already answered isn't answered again when the camera comes back
  useEffect(() => {
    if (effect === effectSeen.current) return
    effectSeen.current = effect
    if (effect.state !== 'stopped' || effect.reason === 'too-slow' || !cameraOn) return
    setEffectStopped(true)
    setCameraOn(false)
    preview.current?.setCamera(false).catch(() => {})
  }, [effect, cameraOn])

  // A secure room's lobby is out of screenshots too (6.3); the call takes the guard over
  useEffect(() => {
    if (!secure) return
    session.guard(true)
    return () => {
      if (!handed.current) session.guard(false)
    }
  }, [secure])

  // Leaving the lobby any way at all (Cancel, back, another screen) closes it as Cancel does
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      session.cancelLobby()
      return true
    })
    return () => {
      sub.remove()
      if (!handed.current) session.closeLobby()
    }
  }, [])

  const others = othersIn(roomId).map((person) => who(roomId, person.key))
  // 15.16: your other devices in the call are you, but the call isn't one to start: Join it
  const yours = mineIn(roomId).length
  const start = others.length === 0 && yours === 0
  const online = room
    ? [...room.members.values()].filter((person) => person.online && !person.me)
    : []
  const alone = session.lobbyAlone(roomId)
  const names = [
    ...others.map((person) => person.name || '#' + person.tag),
    ...(yours > 0 ? [t('You (other device)')] : [])
  ]
  const sub = start
    ? t('Nobody is in the call yet')
    : others.length === 0
      ? t('Your other device is in the call.')
      : names.length === 1
        ? t('{names} is in the call.', { names: names[0] })
        : t('{names} are in the call.', {
            names:
              names.length === 2
                ? t('{first} and {second}', { first: names[0], second: names[1] })
                : t('{names} and {count} more', {
                    names: names.slice(0, 2).join(', '),
                    count: names.length - 2
                  })
          })

  const toggleCamera = async () => {
    const want = !cameraOn
    // after a stop the camera comes back without the effect: Off first, then the camera
    if (want && (effectStopped || background.getStatus().state === 'stopped')) {
      background.setPick({ mode: 'off' })
    }
    setEffectStopped(false)
    setCameraOn(want)
    if (preview.current) {
      const on = await preview.current.setCamera(want)
      if (want && !on) setCameraOn(false)
    }
  }
  const flip = async () => {
    if (preview.current) setFacing(await preview.current.flip())
  }
  const join = () => {
    if (alone) return
    settings.set('joinWithMic', micOn)
    settings.set('joinWithCamera', cameraOn)
    handed.current = true
    const ok = session.joinFromLobby({
      muted: !micOn,
      camera: cameraOn,
      facing,
      preview: preview.current
    })
    if (!ok) handed.current = false
  }
  const meeting = lobby?.meeting || null
  const name = room?.name || t('Room')
  const meText = me ? t('{name} (you)', { name: me.name || '#' + me.tag }) : ''

  return (
    <View style={{ flex: 1, backgroundColor: stage.bg, paddingTop: insets.top }}>
      <StatusBar style='light' />
      {/* the header: what this is, the room, who is in its call, Cancel */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingTop: 6,
          paddingBottom: 10,
          paddingHorizontal: 16,
          minHeight: 52
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingVertical: 5,
            paddingHorizontal: 11,
            borderRadius: 999,
            backgroundColor: theme.accentSoft,
            borderWidth: 1,
            borderColor: theme.accentBorder
          }}
        >
          <Icon name={cameraOn ? 'video' : 'phone'} size={18} color={theme.accent} />
          <T size={13} weight={600} color={theme.accent}>
            {t('Before you join')}
          </T>
        </View>
        <View style={{ flex: 1, minWidth: 0, marginStart: 4 }}>
          <T size={17} weight={700} color={stage.text} numberOfLines={1} accessibilityRole='header'>
            {meeting?.title && meeting.title !== name ? name + ' · ' + meeting.title : name}
          </T>
          <T size={12} color={stage.sub} numberOfLines={1}>
            {sub}
          </T>
        </View>
        <Pressable
          accessibilityRole='button'
          onPress={session.cancelLobby}
          hitSlop={8}
          style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 6 }}
        >
          <T size={17} weight={600} color={theme.accent}>
            {t('Cancel')}
          </T>
        </Pressable>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16 }}>
        {meeting && !secure && hasLastTime(roomId, meeting.meetingId) ? (
          <View style={{ marginHorizontal: 16, marginBottom: 8 }}>
            <LastTime
              roomId={roomId}
              meetingId={meeting.meetingId}
              occurrence={meeting.occurrence.split('@').pop() || meeting.occurrence}
            />
          </View>
        ) : null}
        {/* the preview (mobile.css .preview) */}
        <View
          style={{
            marginTop: 8,
            marginHorizontal: 16,
            height: 300,
            borderRadius: 24,
            borderWidth: 1,
            borderColor: stage.tileBorder,
            backgroundColor: cameraOn ? stage.previewB : stage.tile,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            overflow: 'hidden'
          }}
        >
          {cameraOn && !failed ? (
            <media.SelfView
              style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}
              fit='cover'
            />
          ) : null}
          <Avatar
            name={me?.name || me?.tag || '?'}
            look={me?.look ?? 0}
            photo={me?.photo}
            size={64}
          />
          <T size={14} color={stage.sub} align='center' style={{ paddingHorizontal: 24 }}>
            {cameraOn
              ? unavailable
                ? t('Calls need a newer build of Capy')
                : failed
                  ? t("Couldn't open the camera.")
                  : meText
              : effectStopped
                ? t(
                    'The background effect couldn’t keep up on this phone. Nothing went out without it.'
                  )
                : t('Your camera is off')}
          </T>
          {cameraOn && !unavailable && background.supported() ? (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={t('Background: {mode}', { mode: t(background.labelOf(pick)) })}
              onPress={() => setBackdropSheet(true)}
              style={{
                position: 'absolute',
                top: 12,
                start: 12,
                width: 40,
                height: 40,
                borderRadius: theme.android ? 20 : 12,
                backgroundColor: 'rgba(0,0,0,0.4)',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Icon name='backdrop' color='#ffffff' />
            </Pressable>
          ) : null}
          {cameraOn ? (
            <View
              pointerEvents='none'
              style={{
                position: 'absolute',
                top: 60,
                start: 12,
                end: 12,
                alignItems: 'flex-start'
              }}
            >
              <EffectPill />
            </View>
          ) : null}
          {cameraOn ? (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={t('Switch camera')}
              onPress={flip}
              style={{
                position: 'absolute',
                top: 12,
                end: 12,
                width: 40,
                height: 40,
                borderRadius: theme.android ? 20 : 12,
                backgroundColor: 'rgba(0,0,0,0.4)',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Icon name='flip' color='#ffffff' />
            </Pressable>
          ) : null}
          <View style={{ position: 'absolute', bottom: 12, flexDirection: 'row', gap: 10 }}>
            <Toggle
              on={micOn}
              icon='mic'
              offIcon='mic-off'
              label={micOn ? t('Turn off microphone') : t('Turn on microphone')}
              onPress={() => setMicOn(!micOn)}
            />
            <Toggle
              on={cameraOn}
              icon='video'
              offIcon='video-off'
              label={cameraOn ? t('Turn off camera') : t('Turn on camera')}
              onPress={toggleCamera}
            />
          </View>
        </View>

        {/* the mic's level */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            marginTop: 10,
            marginHorizontal: 16,
            paddingVertical: 10,
            paddingHorizontal: 12,
            borderRadius: 14,
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.border
          }}
          accessibilityRole='progressbar'
          accessibilityLabel={t('Microphone level')}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(level * 100) }}
        >
          <Icon
            name={micOn ? 'mic' : 'mic-off'}
            size={18}
            color={micOn && !failed && !unavailable ? theme.success : theme.danger}
          />
          <Levels level={micOn ? level : 0} />
          <T size={13} muted style={{ flex: 1 }} numberOfLines={2}>
            {unavailable
              ? t('Calls need a newer build of Capy')
              : !micOn
                ? t('You’ll join muted')
                : failed
                  ? t("Couldn't open the microphone.")
                  : preview.current
                    ? t('Say something to test your mic')
                    : t('Opening your microphone…')}
          </T>
        </View>

        {start ? (
          <View style={{ marginTop: 14, paddingHorizontal: 20, gap: 6 }}>
            <T
              size={26}
              weight={800}
              color={stage.text}
              style={{ letterSpacing: -0.26 }}
              accessibilityRole='header'
            >
              {t('Start a call?')}
            </T>
            {/* what starting it does, as the desktop's 1.0.12 lobby and call say it: who sees
                it is whoever has Capy open, and with nobody connected to this phone, whoever opens
                Capy while the call is still on (no ring is promised: Do not disturb, a muted
                room or an old call ring nobody) */}
            {alone ? (
              <T size={13} color={stage.sub}>
                {t('Start the call when someone else is here')}
              </T>
            ) : online.length === 0 ? (
              <T size={13} weight={600} color={theme.warning}>
                {t(
                  'Nobody is connected to you right now. Whoever opens Capy while the call is on sees it.'
                )}
              </T>
            ) : (
              <T size={13} color={stage.sub}>
                {room?.name
                  ? t('Everyone in {room} who has Capy open sees the call and can join.', {
                      room: room.name
                    })
                  : t('Everyone in the room who has Capy open sees the call and can join.')}
              </T>
            )}
          </View>
        ) : null}

        <ConnectionCard roomId={roomId} />

        {/* the sound route and the transcript switch (a secure room has none: no transcript) */}
        <View
          style={{
            marginTop: 12,
            marginHorizontal: theme.ios ? 16 : 0,
            backgroundColor: theme.ios ? theme.surface : 'transparent',
            borderWidth: theme.ios ? 1 : 0,
            borderColor: theme.border,
            borderRadius: theme.ios ? 16 : 0,
            overflow: 'hidden'
          }}
        >
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Sound') + (routeNow ? ', ' + routeWord(routeNow) : '')}
            accessibilityState={{ disabled: routes.length < 2 }}
            disabled={routes.length < 2}
            onPress={() => setRouteSheet(true)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingVertical: 10,
              paddingHorizontal: theme.ios ? 16 : 20,
              minHeight: 56,
              borderBottomWidth: secure ? 0 : 1,
              borderColor: theme.border,
              backgroundColor: pressed ? theme.rowPressed : 'transparent'
            })}
          >
            <Tile icon='speaker' />
            <View style={{ flex: 1 }}>
              <T size={16} weight={600}>
                {t('Sound')}
              </T>
              {/* the route once the phone says it; its line keeps its room until then */}
              <T size={13} muted style={{ minHeight: 18 }}>
                {routeNow ? routeWord(routeNow) : ''}
              </T>
            </View>
            <View style={{ width: 18 }}>
              {routes.length > 1 ? <Icon name='chev-d' size={18} color={theme.text4} /> : null}
            </View>
          </Pressable>
          {secure ? null : <AsrSwitch />}
        </View>
      </ScrollView>
      {/* The one action, on the first screen whatever the lobby holds (0.0.2 item 18): a bar at
          the bottom, over the safe area, the rest scrolling above it */}
      <View
        style={{
          paddingTop: 10,
          paddingHorizontal: 20,
          paddingBottom: insets.bottom + 10,
          gap: 4,
          borderTopWidth: 1,
          borderTopColor: stage.tileBorder,
          backgroundColor: stage.bg
        }}
      >
        <Button
          kind='green'
          wide
          icon='phone'
          label={
            start
              ? online.length === 0 && !secure
                ? t('Start call anyway')
                : t('Start call')
              : t('Join call')
          }
          disabled={alone}
          onPress={join}
        />
        {start && online.length === 0 && !secure ? (
          <Button
            kind='quiet'
            wide
            label={t('Schedule a meeting instead')}
            onPress={() => {
              session.cancelLobby()
              navigate('meetings.Schedule', { roomId })
            }}
          />
        ) : null}
      </View>
      <BackgroundSheet
        visible={backdropSheet}
        onClose={() => setBackdropSheet(false)}
        camera={cameraOn}
        secure={secure}
      />
      <ActionSheet
        visible={routeSheet}
        onClose={() => setRouteSheet(false)}
        title={t('Sound')}
        actions={routes.map((one) => ({
          label: routeWord(one),
          checked: routeNow !== null && one === routeNow,
          run: () => {
            preview.current?.setRoute(one)
            setRouteNow(one)
          }
        }))}
      />
    </View>
  )
}

function Tile({ icon }: { icon: string }) {
  const theme = useTheme()
  return (
    <View
      style={{
        width: 36,
        height: 36,
        borderRadius: theme.android ? 18 : 10,
        backgroundColor: theme.surface2,
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      <Icon name={icon} size={18} color={theme.text2} />
    </View>
  )
}

function Toggle({
  on,
  icon,
  offIcon,
  label,
  onPress
}: {
  on: boolean
  icon: string
  offIcon: string
  label: string
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        width: 54,
        height: 54,
        borderRadius: 27,
        backgroundColor: on ? stage.button : stage.off,
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      <Icon name={on ? icon : offIcon} color={on ? stage.buttonText : stage.offText} />
    </Pressable>
  )
}

// The level as eleven bars of one height (mobile.css .lvl-bars): as many lit as the mic's measured
// level reaches, the rest unlit. No bar's height pretends to be a waveform
const BARS = 11
function Levels({ level }: { level: number }) {
  const theme = useTheme()
  const lit = Math.round(Math.min(1, Math.max(0, level)) * BARS)
  return (
    <View
      style={{ flexDirection: 'row', gap: 2, alignItems: 'center', height: 18 }}
      accessibilityElementsHidden
    >
      {Array.from({ length: BARS }, (_, i) => (
        <View
          key={i}
          style={{
            width: 4,
            height: 14,
            borderRadius: 2,
            backgroundColor: i < lit ? theme.connGood : theme.borderStrong
          }}
        />
      ))}
    </View>
  )
}

// "Your connection" (12.9, 16v, call/connection.js createLobbyCard): the signal, the word, Test (it
// says "Testing…" and keeps its size), a line on what it means and the Details line with what the
// test measured (empty, its room kept, until something was). It measures when the lobby opens and
// again on Test, sending this phone's own call rates (SHAPE) for the worker to test with. Nothing
// in it moves between readings (10.8): the line keeps two lines, Details two (one doesn't hold the
// five facts at a phone's width)
function ConnectionCard({ roomId }: { roomId: string }) {
  const theme = useTheme()
  const [reading, setReading] = useState<Reading | null>(null)
  const [testing, setTesting] = useState(false)
  const turn = useRef(0)
  const alive = useRef(true)
  useEffect(
    () => () => {
      alive.current = false
    },
    []
  )
  const test = async () => {
    if (testing || !roomId) return
    setTesting(true)
    const ref = 'conn-' + ++turn.current + '-' + Date.now()
    const answered = Promise.race([
      bus.once((message) => message.type === 'connection-test' && message.ref === ref, TEST_WAIT),
      bus
        .once(
          (message) => message.type === 'error' && message.request === 'test-connection',
          TEST_WAIT
        )
        .then(() => null)
    ])
    bus.send({ type: 'test-connection', roomId, ref, shape: SHAPE })
    perf.mark('probe sent')
    try {
      const answer = await answered
      perf.mark('probe answered')
      if (answer && alive.current) setReading(fromTest(answer))
    } catch {
      // a test that doesn't come back in 20 s gives up quietly: the card keeps what it had
    } finally {
      if (alive.current) setTesting(false)
    }
  }
  useEffect(() => {
    test()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId])
  const level = levelOf(reading?.level)
  const word = wordOf(level, reading)
  const look =
    level === 'good'
      ? { fg: theme.connGood, bg: theme.connGoodSoft }
      : level === 'fair'
        ? { fg: theme.connFair, bg: theme.connFairSoft }
        : level === 'poor'
          ? { fg: theme.connPoor, bg: theme.connPoorSoft }
          : { fg: theme.text3, bg: theme.surface2 }
  const sentence = explainLobby(reading)
  const details = detailsOf(reading)
  return (
    <View
      style={{
        marginTop: 10,
        marginHorizontal: 16,
        padding: 14,
        gap: 10,
        borderRadius: 16,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40 }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: theme.android ? 20 : 10,
            backgroundColor: look.bg,
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Signal level={level ?? 'none'} dim />
        </View>
        <View
          style={{ flex: 1, minWidth: 0 }}
          accessible
          accessibilityLabel={t('Your connection') + ': ' + word}
          accessibilityLiveRegion='polite'
        >
          <T
            size={10.5}
            mono
            color={theme.text3}
            style={{ letterSpacing: 1.6, textTransform: 'uppercase' }}
            numberOfLines={1}
          >
            {t('Your connection')}
          </T>
          <T size={18} weight={700} color={look.fg} numberOfLines={1}>
            {word}
          </T>
        </View>
        <Button
          small
          label={testing ? t('Testing…') : t('Test')}
          said={testing ? 'Testing…' : 'Test'}
          also={['Test', 'Testing…']}
          disabled={testing}
          accessibilityLabel={t('Test the connection again')}
          onPress={test}
        />
      </View>
      {/* what it means, what to expect and what to change: always two lines' room */}
      <T
        size={13}
        lineHeight={18}
        color={theme.text3}
        numberOfLines={2}
        style={{ minHeight: 36 }}
        accessibilityLabel={sentence}
      >
        {sentence}
      </T>
      {/* Details (16v): only what the test measured, two lines; its room is kept while empty */}
      <View
        style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, height: 32 }}
        accessible={details !== ''}
        accessibilityLabel={details ? t('Details') + ': ' + details : undefined}
      >
        {details ? (
          <>
            <T size={11} lineHeight={16} weight={600} color={theme.text3}>
              {t('Details')}
            </T>
            <T
              size={11}
              lineHeight={16}
              mono
              color={theme.text3}
              numberOfLines={2}
              style={{ flex: 1 }}
            >
              {details}
            </T>
          </>
        ) : null}
      </View>
    </View>
  )
}
