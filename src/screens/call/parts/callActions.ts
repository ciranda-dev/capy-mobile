import { t } from '../../../i18n'
import { get as getPref, set as setPref } from '../../settings/prefs'
import * as session from '../state/session'
import { mediaState, setAudioOnly, setRoute, stopShare } from '../state/callMedia'
import * as deckState from '../state/deck'
import type { Route } from '../media'
import type { Action } from './ActionSheet'
import type { Person } from './people'

export type Sheetname =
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

export function moreActions({
  secure,
  owner,
  others,
  role,
  setSheet,
  sharing,
  audioOnly,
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
  audioOnly: boolean
  support: 'yes' | 'no' | 'none'
  backdrop: string | null
  pdf: 'on' | 'off' | null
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
    if (support !== 'none') actions.push(shareAction(sharing, support, audioOnly, setSheet))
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
      { label: t('Questions'), icon: 'help', run: () => session.openPanel('questions') },
      {
        label: t('Captions'),
        icon: 'doc',
        toggle: session.captionsOn(),
        run: () => session.setCaptions(!session.captionsOn())
      }
    )
  }
  actions.push({
    label: t('Audio only'),
    icon: 'video-off',
    hint: t('No video goes out or comes in, for a weak connection'),
    toggle: audioOnly,
    run: () => {
      setAudioOnly(!audioOnly)
    }
  })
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

function shareAction(
  sharing: 'off' | 'pending' | 'on',
  support: 'yes' | 'no',
  audioOnly: boolean,
  setSheet: (name: Sheetname) => void
): Action {
  if (sharing === 'on') {
    return {
      label: t('Stop sharing your screen'),
      icon: 'monitor',
      hint: t('Everyone in the call sees your screen'),
      run: stopShare
    }
  }
  if (support === 'no' || audioOnly) {
    return {
      label: t('Share your screen'),
      icon: 'monitor',
      hint: audioOnly
        ? t('Turn off audio only to share your screen')
        : t('Not available on this phone'),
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

export function routeActions(): Action[] {
  return mediaState.routes.map((route) => ({
    label: ROUTE_WORDS[route](),
    icon: ROUTE_ICONS[route],
    checked: mediaState.route === route,
    run: () => {
      setRoute(route)
    }
  }))
}

export function routeWord(route: Route) {
  return ROUTE_WORDS[route]()
}

const BACK_LINES: Record<Exclude<Route, 'earpiece'>, () => string> = {
  speaker: () => t('Back on speaker'),
  wired: () => t('Back on headphones'),
  bluetooth: () => t('Back on Bluetooth')
}

export function backLine(route: Route) {
  return route === 'earpiece' ? '' : BACK_LINES[route]()
}

export function ownerActions(person: Person): Action[] {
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
    run: () => session.control(person.key, 'remove')
  })
  return actions
}
