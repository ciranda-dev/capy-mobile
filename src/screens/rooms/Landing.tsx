// Where a create or a join ends (the desktop's newroom.js roomsAdded, alreadyIn and failed), mounted
// once over every screen: a room you made opens; a join that landed opens its room if you were
// waiting for it (G3 on screen), or says so with Open if you went on to something else; an invite of
// a room you're in opens that room, saying so (13.18); a join the room refused says why.
import { useEffect } from 'react'
import { StackActions } from '@react-navigation/native'
import { navigationRef } from '../../navigation'
import { t } from '../../i18n'
import { getRoom, onEvent } from '../../store/rooms'
import { snack } from './parts/Snack'
import * as bus from '../../worker/bus'

// The screens of the rooms area a landing replaces (the join and create forms, the wait)
const WAITING = new Set(['rooms.New', 'rooms.Waiting'])

let failure: { message: string; invite: string } | null = null

// G3 reads why its join failed when it's on screen; the join form puts the invite back
export function takeFailure() {
  const was = failure
  failure = null
  return was
}

function currentRoute() {
  return navigationRef.isReady() ? navigationRef.getCurrentRoute() : undefined
}

function openRoom(roomId: string) {
  if (!navigationRef.isReady()) return
  const route = currentRoute()
  if (route && WAITING.has(route.name)) {
    navigationRef.dispatch(StackActions.replace('chat.Chat', { roomId }))
  } else {
    navigationRef.navigate('chat.Chat', { roomId })
  }
}

export function Landing() {
  // Once, at a start (13.2): a secure room whose sealed file this phone's keychain can't open any
  // more was erased here, as one whose time ran out is
  bus.useWorker('secure-unreadable', () =>
    snack(t('A secure room this phone could no longer open was erased here'), { duration: 8000 })
  )
  useEffect(
    () =>
      onEvent((event) => {
        if (event.type === 'landed') {
          const room = getRoom(event.roomId)
          const waiting = WAITING.has(currentRoute()?.name ?? '')
          if (event.how === 'created' || waiting) {
            openRoom(event.roomId)
            return
          }
          snack(t("You're in {room}", { room: room?.name || t('this room') }), {
            action: { label: t('Open'), run: () => openRoom(event.roomId) },
            duration: 8000
          })
        } else if (event.type === 'already-in') {
          const room = getRoom(event.roomId)
          const notice = event.rejoined
            ? t('You’re back in {room}', { room: room?.name || t('this room') })
            : t('You’re already in this room')
          openRoom(event.roomId)
          snack(notice)
        } else if (event.type === 'join-failed') {
          const route = currentRoute()
          if (route && WAITING.has(route.name)) {
            // the wait gives way to the form again, with why and the invite in it
            failure = { message: event.message, invite: event.invite }
            navigationRef.dispatch(
              StackActions.replace('rooms.New', { mode: 'join', invite: event.invite, failed: 1 })
            )
            return
          }
          failure = { message: event.message, invite: event.invite }
          snack(t("Couldn't join the room"), {
            action: {
              label: t('Try again'),
              run: () =>
                navigationRef.navigate('rooms.New', {
                  mode: 'join',
                  invite: event.invite,
                  failed: 1
                })
            },
            duration: 8000
          })
        } else if (event.type === 'create-failed') {
          if (currentRoute()?.name !== 'rooms.New') snack(t("Couldn't create the room"))
        }
      }),
    []
  )
  return null
}
