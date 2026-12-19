/* global __DEV__ */
// Dev builds only (registered when __DEV__): a dev link into the call's screens with a real room of
// this phone's, for checking them on a simulator with no taps:
//   capy://dev/call.Dev?room=<name or id>&to=lobby|call|notes|leave|minimize|close&camera=1
//     &panel=insights&theme=light
// lobby: openCall (the lobby, as the room's Call pill does); call: the lobby's Join straight away;
// notes: the latest ended call's notes. It replaces itself with the screen it opens.
import { useEffect, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { StackActions } from '@react-navigation/native'
import { navigationRef } from '../../../navigation'
import { listedRooms, getRoom, rooms, useRoom } from '../../../store/rooms'
import { Screen, T, TopBar } from '../../../ui'
import { t } from '../../../i18n'
import { CallCards } from '../cards/CallCards'
import * as settings from '../../../store/settings'
import * as bus from '../../../worker/bus'
import * as session from '../state/session'

type Params = {
  room?: string
  to?: string
  camera?: string
  tab?: string
  panel?: string
  theme?: string
}

export function DevStart({ route }: { route: { params?: Params } }) {
  const [said, setSaid] = useState('…')
  useEffect(() => {
    if (!__DEV__) return
    const params = route.params || {}
    if (params.theme) settings.set('theme', params.theme)
    let tries = 0
    const go = () => {
      const wanted = String(params.room || '')
      const all = listedRooms()
      const room =
        getRoom(wanted) ||
        all.find((one) => one.name === wanted) ||
        all.find((one) => !one.secure && !one.waiting) ||
        null
      if (!room) {
        if (tries++ < 40) return setTimeout(go, 250)
        setSaid('no room on this phone (' + rooms.size + ')')
        return
      }
      const to = params.to || 'lobby'
      // the call you're in: leave it, close its panel, or go back to its room (C7)
      if (to === 'leave' || to === 'minimize' || to === 'close') {
        navigationRef.dispatch(StackActions.pop())
        if (to === 'leave') session.leave()
        else if (to === 'close') {
          if (session.state.lobby) session.cancelLobby()
          else session.closePanel()
        } else setTimeout(session.minimize, 300)
        return
      }
      if (to === 'cards') {
        if (!(room.calls || []).some((one: any) => one && one.endedAt)) {
          if (tries === 1 || tries % 8 === 0) bus.send({ type: 'get-calls', roomId: room.id })
          if (tries++ < 40) return setTimeout(go, 250)
        }
        navigationRef.dispatch(StackActions.replace('call.DevCards', { roomId: room.id }))
        return
      }
      if (to === 'notes') {
        const call = (room.calls || []).find((one: any) => one && one.endedAt)
        if (!call) {
          if (tries === 1 || tries % 8 === 0) bus.send({ type: 'get-calls', roomId: room.id })
          if (tries++ < 40) return setTimeout(go, 250)
          return setSaid('no ended call in ' + room.name)
        }
        navigationRef.dispatch(
          StackActions.replace('call.Notes', { roomId: room.id, callId: call.id, tab: params.tab })
        )
        return
      }
      navigationRef.dispatch(StackActions.pop())
      session.openCall(room.id, { camera: params.camera === '1' })
      if (to === 'call') {
        setTimeout(() => {
          session.joinFromLobby({
            muted: false,
            camera: params.camera === '1',
            facing: 'front',
            preview: null
          })
          if (params.panel) {
            setTimeout(() => session.openPanel(params.panel as session.PanelTab), 600)
          }
        }, 800)
      }
    }
    go()
  }, [route.params])
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <T muted>{said}</T>
    </View>
  )
}

// D1 as the room shows it, for a screenshot: the latest ended call's cards on the room's ground
export function DevCards({ route }: { route: { params?: { roomId?: string } } }) {
  const roomId = String(route.params?.roomId || '')
  const room = useRoom(roomId)
  const call = (room?.calls || []).find((one: any) => one && one.endedAt)
  return (
    <Screen>
      <TopBar back={t('Rooms')} title={room?.name || ''} />
      <ScrollView
        contentContainerStyle={{ padding: 12, gap: 8, flexGrow: 1, justifyContent: 'flex-end' }}
      >
        {call ? <CallCards roomId={roomId} call={call} /> : <T muted>no ended call</T>}
      </ScrollView>
    </Screen>
  )
}
