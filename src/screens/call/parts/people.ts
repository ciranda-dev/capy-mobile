import { getMe } from '../../../store/me'
import { t } from '../../../i18n'
import { mineIn, peopleIn, who, type InCall, type Who } from '../state/calls'
import { mediaState } from '../state/callMedia'
import { deviceTiles } from '../lib/devices'

export type Person = Who &
  InCall & {
    muted: boolean
    place: number | null
    tile: string
    device: number | null
    picture?: 'restarting' | 'stalled'
    effectStopped?: boolean
  }

export function callPeople(roomId: string | null): Person[] {
  if (!roomId) return []
  const list = peopleIn(roomId)
  const unseen = mediaState.audioOnly ? { video: false, screen: false } : {}
  const others = list
    .filter((person) => !person.me)
    .sort((a, b) => a.at - b.at)
    .map((person) => ({
      ...who(roomId, person.key),
      ...person,
      ...unseen,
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
        screen: false,
        huddle: false,
        recording: false,
        studio: false,
        voices: false
      }),
      me: true,
      speaking: mediaState.talking,
      video: mediaState.camera,
      picture: mediaState.camera ? (mediaState.picture ?? undefined) : undefined,
      effectStopped: !mediaState.camera && mediaState.effectStopped,
      muted: !mediaState.ready || mediaState.muted,
      place: null,
      tile: 'person:' + me.key,
      device: null
    } as Person)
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
        huddle: false,
        recording: false,
        studio: false,
        voices: false,
        speaking: device.speaking,
        video: device.video,
        screen: device.screen,
        ...unseen,
        muted: false,
        place: null,
        tile: device.tile,
        device: device.n
      })
    }
  }
  const raised = out
    .filter((person) => person.handAt !== null && person.handAt !== undefined)
    .sort((a, b) => (a.handAt as number) - (b.handAt as number))
  raised.forEach((person, i) => {
    person.place = i + 1
  })
  return out
}

export function shownOf(people: Person[], pinned: string | null) {
  return (
    people.find((person) => person.tile === pinned && !person.me) ||
    people.find((person) => !person.me && !person.device && person.speaking) ||
    people.find((person) => !person.me && !person.device) ||
    people.find((person) => person.device) ||
    people.find((person) => person.me)
  )
}

export function handsOf(people: Person[]) {
  return people
    .filter((person) => person.place !== null)
    .sort((a, b) => (a.place as number) - (b.place as number))
}

export function labelOf(person: { name: string | null; tag: string; device?: number | null }) {
  if (person.device) return t('You (other device)')
  return person.name || '#' + person.tag
}
