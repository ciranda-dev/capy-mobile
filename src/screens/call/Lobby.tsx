import { useEffect, useRef, useState } from 'react'
import { BackHandler, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { useTheme } from '../../theme/theme'
import { Button, Icon, T } from '../../ui'
import { t } from '../../i18n'
import { useRoom } from '../../store/rooms'
import { useMe } from '../../store/me'
import * as settings from '../../store/settings'
import { navigate } from '../../navigation'
import { LastTime, hasLastTime } from '../meetings'
import * as session from './state/session'
import { mineIn, nameOf, othersIn, signal as callsSignal } from './state/calls'
import { media, type Facing, type Preview, type Route } from './media'
import { stage } from './parts/colors'
import { ActionSheet } from './parts/ActionSheet'
import { routeWord } from './parts/callActions'
import { AsrSwitch } from './parts/AsrSwitch'
import * as perf from '../../lib/perf'
import * as background from '../../media/background'
import { BackgroundSheet } from './parts/BackgroundSheet'
import { ConnectionCard } from './parts/ConnectionCard'
import { MicLevel } from './parts/MicLevel'
import { LobbyPreview } from './parts/LobbyPreview'

const { state } = session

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
  const [unavailable] = useState(() => !media.available())
  const [routeNow, setRouteNow] = useState<Route | null>(null)
  const [routes, setRoutes] = useState<Route[]>([])
  const [routeSheet, setRouteSheet] = useState(false)
  const preview = useRef<Preview | null>(null)
  const handed = useRef(false)
  const pick = background.usePick()
  const effect = background.useStatus()
  const [backdropSheet, setBackdropSheet] = useState(false)
  const [effectStopped, setEffectStopped] = useState(false)
  const effectSeen = useRef(effect)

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

  useEffect(() => {
    if (effect === effectSeen.current) return
    effectSeen.current = effect
    if (effect.state !== 'stopped' || effect.reason === 'too-slow' || !cameraOn) return
    setEffectStopped(true)
    setCameraOn(false)
    preview.current?.setCamera(false).catch(() => {})
  }, [effect, cameraOn])

  useEffect(() => {
    if (!secure) return
    session.guard(true)
    return () => {
      if (!handed.current) session.guard(false)
    }
  }, [secure])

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

  const others = othersIn(roomId)
  const yours = mineIn(roomId).length
  const start = others.length === 0 && yours === 0
  const online = room
    ? [...room.members.values()].filter((person) => person.online && !person.me)
    : []
  const alone = session.lobbyAlone(roomId)
  const names = [
    ...others.map((person) => nameOf(roomId, person.key)),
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

  return (
    <View style={{ flex: 1, backgroundColor: stage.bg, paddingTop: insets.top }}>
      <StatusBar style='light' />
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
        <LobbyPreview
          me={me}
          pick={pick}
          cameraOn={cameraOn}
          micOn={micOn}
          failed={failed}
          unavailable={unavailable}
          effectStopped={effectStopped}
          onBackground={() => setBackdropSheet(true)}
          onFlip={flip}
          onMic={() => setMicOn(!micOn)}
          onCamera={toggleCamera}
        />

        <MicLevel
          micOn={micOn}
          level={level}
          failed={failed}
          unavailable={unavailable}
          opened={!!preview.current}
        />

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
