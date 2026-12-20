import { native, onRoute as onNativeRoute, type RouteState } from './native'
import { startSensor, type Reading } from './handset'
import {
  NO_HANDSET,
  far,
  near,
  pickOf,
  sensorWanted,
  systemRoute,
  type Handset
} from './handset-rules'
import { emitter } from './emitter'
import type { Route } from './types'

const ASKED_FOR = 1500

export function routeOf(value: string): Route {
  return value === 'earpiece' || value === 'bluetooth' || value === 'wired' ? value : 'speaker'
}

function headset(route: Route) {
  return route === 'bluetooth' || route === 'wired'
}

export function createCallRoute({ handset, camera }: { handset: boolean; camera: () => boolean }) {
  let reported: RouteState = { route: 'speaker', routes: ['speaker'] }
  let asked: { route: Route; at: number } | null = null
  let hand: Handset = NO_HANDSET
  let enabled = handset
  let running = false
  let stopped = false
  let sensing = false
  let sensorStop: (() => void) | null = null
  let sensorTurn = 0
  let sensorFailed = false
  const changes = emitter<[Route, Route[]]>()
  const handsets = emitter<[Route | null]>()

  function route(): Route {
    const now = routeOf(reported.route)
    if (!asked || headset(now) || performance.now() - asked.at > ASKED_FOR) return now
    return asked.route
  }

  function routes() {
    return reported.routes.map(routeOf)
  }

  function moveTo(to: Route) {
    asked = { route: to, at: performance.now() }
    native!.setRoute(to).catch((err) => console.warn('handset: route', err?.message))
  }

  function sensor() {
    const want = !stopped && !sensorFailed && sensorWanted({ running, enabled, camera: camera() })
    if (want === sensing) return
    sensing = want
    const turn = ++sensorTurn
    if (!want) {
      sensorStop?.()
      sensorStop = null
      leaveEar(false)
      return
    }
    startSensor((next) => {
      if (turn === sensorTurn) reading(next)
    })
      .then((stop) => {
        if (turn !== sensorTurn) return stop?.()
        if (!stop) {
          sensing = false
          sensorFailed = true
          return
        }
        sensorStop = stop
      })
      .catch(() => {})
  }

  function reading(next: Reading) {
    if (stopped) return
    if (next === 'near') return toEar()
    if (next === 'far') return leaveEar(true)
    if (next === 'error') {
      sensorFailed = true
      sensor()
    }
  }

  function toEar() {
    const { state, to } = near(hand, route())
    if (state === hand) return
    hand = state
    if (to) moveTo(to)
    handsets.emit(null)
  }

  function leaveEar(say: boolean) {
    const { state, to, back } = far(hand, { route: route(), routes: routes(), camera: camera() })
    if (state === hand) return
    hand = state
    if (to) moveTo(to)
    handsets.emit(say ? back : null)
  }

  return {
    route,
    routes,
    picked: () => pickOf(hand, route()),
    handset: () => hand.on,
    onRoute: changes.on,
    onHandset: handsets.on,
    sensor,
    listen() {
      return onNativeRoute((state) => {
        reported = state
        const now = routeOf(state.route)
        if (asked && (now === asked.route || headset(now))) asked = null
        const next = systemRoute(hand, now)
        const ended = next !== hand
        hand = next
        changes.emit(now, state.routes.map(routeOf))
        if (ended) handsets.emit(null)
      })
    },
    begin(lobbyRoute: Route | null): Promise<void> | null {
      reported = native!.getRoute()
      const hasHeadset = reported.routes.some((one) => one === 'bluetooth' || one === 'wired')
      const to = lobbyRoute ?? (hasHeadset ? null : camera() ? 'speaker' : 'earpiece')
      if (!to || to === reported.route) return null
      asked = { route: to, at: performance.now() }
      return native!.setRoute(to).catch(() => {})
    },
    run() {
      running = true
      sensor()
    },
    async set(to: Route) {
      const was = hand.on
      hand = NO_HANDSET
      if (was) handsets.emit(null)
      asked = { route: to, at: performance.now() }
      await native!.setRoute(to)
    },
    setHandsetMode(on: boolean) {
      if (on === enabled) return
      enabled = on
      sensor()
    },
    devProximity(next: Reading) {
      if (sensorWanted({ running, enabled, camera: camera() })) reading(next)
    },
    stop() {
      stopped = true
      sensorTurn++
      sensorStop?.()
      sensorStop = null
      sensing = false
      hand = NO_HANDSET
    }
  }
}
