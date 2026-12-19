// The people of your call as the stage draws them (desktop call.js people(), hands() and, 15.16,
// stageItems' tiles of your other devices): the others, longest in first, then you, then each of your
// other devices in the call as a tile of yours ("You (other device)": you, counted once, never someone
// else); each with their profile, what the worker says of their call state, and for you what this
// phone knows (your detector, your camera, your mute)
import { getMe } from '../../../store/me'
import { t } from '../../../i18n'
import { mineIn, peopleIn, who, type InCall, type Who } from '../state/calls'
import { state, mediaState } from '../state/session'
import { deviceTiles } from '../lib/devices'

export type Person = Who &
  InCall & {
    muted: boolean // only known for you: the others' apps don't say
    place: number | null // your place in line with a raised hand, 1 first
    tile: string // the tile's own id: 'person:<key>', or 'device:<n>' for your other device n
    device: number | null // 15.16: one of your other devices (1 first), whose key is yours
    // 0.0.4 item 7, yours only: your camera is on and gives no frames (session.ts mediaState)
    picture?: 'restarting' | 'stalled'
    // 1.0.20, yours only: the background effect stopped and your camera went off for the others
    effectStopped?: boolean
  }

export function callPeople(roomId: string | null): Person[] {
  if (!roomId) return []
  const list = peopleIn(roomId)
  const others = list
    .filter((person) => !person.me)
    .sort((a, b) => a.at - b.at)
    .map((person) => ({
      ...who(roomId, person.key),
      ...person,
      me: false,
      muted: false,
      place: null,
      tile: 'person:' + person.key,
      device: null
    }))
  const me = getMe()
  const mine = list.find((person) => person.me)
  const out: Person[] = [...others]
  if (me) {
    out.push({
      ...who(roomId, me.key),
      ...(mine || {
        key: me.key,
        ms: 0,
        hand: null,
        moveOn: null,
        quality: null,
        group: null,
        at: Date.now(),
        handAt: null,
        screen: false
      }),
      me: true,
      speaking: state.talking,
      video: mediaState.camera,
      picture: mediaState.camera ? (mediaState.picture ?? undefined) : undefined,
      effectStopped: !mediaState.camera && mediaState.effectStopped,
      muted: !mediaState.ready || mediaState.muted,
      place: null,
      tile: 'person:' + me.key,
      device: null
    } as Person)
    // 15.16: your other devices in the call. Their voice, camera and screen come from your own key
    // (the worker names a frame by the identity it proved), so each tile draws what that key sends
    const now = Date.now()
    for (const device of deviceTiles(mineIn(roomId))) {
      out.push({
        ...who(roomId, me.key),
        key: me.key,
        ms: Math.max(0, now - device.since),
        hand: null,
        moveOn: null,
        quality: null,
        group: null,
        at: device.since,
        handAt: null,
        me: false,
        speaking: device.speaking,
        video: device.video,
        screen: device.screen,
        muted: false,
        place: null,
        tile: device.tile,
        device: device.n
      })
    }
  }
  // raised hands, first raised first (8.2)
  const raised = out
    .filter((person) => person.handAt !== null && person.handAt !== undefined)
    .sort((a, b) => (a.handAt as number) - (b.handAt as number))
  raised.forEach((person, i) => {
    person.place = i + 1
  })
  return out
}

export function handsOf(people: Person[]) {
  return people
    .filter((person) => person.place !== null)
    .sort((a, b) => (a.place as number) - (b.place as number))
}

// The name a tile says: "You (other device)" for your other device, else their name or #tag
export function labelOf(person: { name: string | null; tag: string; device?: number | null }) {
  if (person.device) return t('You (other device)')
  return person.name || '#' + person.tag
}
