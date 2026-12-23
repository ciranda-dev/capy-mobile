import { AppState, Platform } from 'react-native'
import * as bus from '../../../worker/bus'
import { onLeaving } from '../../../store/leaving'
import { getMe, subscribe as onMe } from '../../../store/me'
import { getRoom, subscribe as onRooms } from '../../../store/rooms'
import { t } from '../../../i18n'
import * as calls from './calls'
import * as ring from './ring'
import * as agenda from './agenda'
import * as missed from './missed'
import * as polls from './polls'
import * as questions from './questions'
import * as round from './round'
import * as deck from './deck'
import { toast } from './toast'
import { listOf, isObject } from '../lib/safe'
import { startNotesDoc } from './sharedNotes'
import { media } from '../media'
import { signal } from './sessionSignal'
import { followApp, init as initMedia, mutedByOwner, mutedFromCallKit } from './callMedia'
import { controlsDone } from './controls'
import * as ink from './ink'
import {
  state,
  insightsSignal,
  answer,
  leave,
  closeLobby,
  float,
  captionOthers,
  syncOthers,
  START_ALONE,
  type Segment,
  type Mark
} from './session'

let wired = false
let askedNotes: string | null = null

export function init() {
  if (wired) return
  wired = true
  calls.init()
  ring.init()
  agenda.init()
  missed.init()
  polls.init()
  questions.init()
  round.init()
  deck.init()
  AppState.addEventListener('change', (next) => followApp(next, Platform.OS === 'ios'))
  onLeaving(() => {
    closeLobby()
    if (state.roomId) leave({ quiet: true, toChat: false })
  })
  calls.onCall((roomId, list, before, changed) => {
    if (state.lobby?.roomId === roomId && changed) signal.changed()
    if (roomId !== state.roomId) return
    const callId = calls.callIdOf(roomId)
    if (callId) {
      startNotesDoc(roomId, callId)
      if (askedNotes !== callId) {
        askedNotes = callId
        bus.send({ type: 'get-notes', roomId, callId })
      }
    }
    const raised = (person: calls.InCall) => person.handAt !== null
    const newHand = list.some(
      (person) =>
        raised(person) && !raised(before.find((old) => old.key === person.key) || ({} as any))
    )
    if (before.length > 0 && newHand) media.tones.handUp()
    controlsDone(roomId, list)
    ink.follow(roomId, callId, list, calls.mineIn(roomId))
    syncOthers(list)
    if (changed) signal.changed()
  })
  bus.on((message) => {
    switch (message.type) {
      case 'call-ended':
        if (message.roomId !== state.roomId) return
        leave({ tell: false, toChat: true })
        toast(
          t('{name} ended the call for everyone', {
            name: calls.nameOf(message.roomId, message.by)
          })
        )
        return
      case 'call-control':
        return controlled(message)
      case 'call-full':
        if (message.roomId !== state.roomId) return
        leave({ tell: false, toChat: true })
        toast(t('The call filled up just before you. You can join when someone leaves'))
        return
      case 'screen-ink':
        if (message.roomId === state.roomId) ink.take(message)
        return
      case 'reaction':
        if (message.roomId !== state.roomId) return
        float(message.from, message.emoji, calls.nameOf(message.roomId, message.from))
        return
      case 'insights':
        if (message.roomId !== state.roomId) return
        state.insights = message.insights
        insightsSignal.changed()
        return
      case 'calls': {
        if (message.roomId !== state.roomId) return
        const callId = calls.callIdOf(state.roomId)
        const call = listOf(message.calls).find((item: any) => item?.id === callId)
        if (call && call.segments !== state.live.segments.length) {
          bus.send({ type: 'get-notes', roomId: state.roomId, callId })
        }
        return
      }
      case 'notes': {
        if (message.roomId !== state.roomId || message.callId !== calls.callIdOf(state.roomId)) {
          return
        }
        state.live = {
          callId: message.callId,
          segments: listOf<Segment>(message.segments).filter(isObject),
          marks: listOf<Mark>(message.marks).filter(isObject)
        }
        captionOthers()
        signal.changed()
        return
      }
      case 'room-erased':
      case 'room-left':
        if (state.lobby?.roomId === message.roomId) closeLobby()
        if (message.roomId === state.roomId) leave({ quiet: true, tell: false, toChat: false })
        return
      case 'error':
        if (message.request === 'join-call' && message.message === START_ALONE) {
          if (message.roomId !== state.roomId) return
          leave({ quiet: true, tell: false, toChat: true })
          toast(t('Start the call when someone else is here'))
        } else if (message.request === 'mark-decision' || message.request === 'mark-task') {
          toast(t('Couldn’t mark the moment. Try again.'))
        }
        return
      case 'identity':
        if (message.state === 'ready') return
        closeLobby()
        if (state.roomId) leave({ quiet: true, tell: false, toChat: false })
        ring.reset()
        return
    }
  })
  initMedia()
  media.followCallKit({
    ringing: ring.systemRang,
    answer: (roomId) => whenKnown(roomId, () => answer(roomId)),
    end: (roomId) => {
      if (waiting?.roomId === roomId) waiting.cancel()
      if (state.roomId === roomId) leave({ toChat: true })
      else if (ring.ringingNow()?.roomId === roomId) ring.stop()
    },
    mute: mutedFromCallKit
  })
}

const KNOWN_MS = 30000
let waiting: { roomId: string; cancel: () => void } | null = null

// a call answered with Capy closed waits for the worker to know the room and who is in its call
function whenKnown(roomId: string, go: () => void) {
  waiting?.cancel()
  const known = () => !!getMe() && !!getRoom(roomId) && calls.othersIn(roomId).length > 0
  if (known()) return go()
  const offs: (() => void)[] = []
  const done = () => {
    clearTimeout(timer)
    for (const off of offs) off()
    waiting = null
  }
  const timer = setTimeout(() => {
    done()
    if (!state.roomId) media.reportEnded()
  }, KNOWN_MS)
  waiting = { roomId, cancel: done }
  const check = () => {
    if (!known()) return
    done()
    go()
  }
  offs.push(onMe(check), onRooms(check), calls.onCall(check))
}

function controlled({ roomId, by, action }: any) {
  if (roomId !== state.roomId) return
  const name = calls.nameOf(roomId, by)
  if (action === 'mute') {
    mutedByOwner()
    toast(t('{name} muted you. Unmute when you want to talk', { name }))
  }
  if (action === 'lower') toast(t('{name} lowered your hand', { name }))
  if (action === 'remove') {
    leave({ tell: false, toChat: true })
    toast(t('{name} took you out of the call. You can join again', { name }))
  }
  signal.changed()
}
