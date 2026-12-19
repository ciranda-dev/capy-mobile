import {
  native,
  holdAudio,
  holdCamera,
  flipCamera,
  facingNow,
  onRoute as onNativeRoute
} from './native'
import * as worklet from './worklet'
import * as perf from '../lib/perf'
import { emitter } from './emitter'
import { routeOf } from './call-route'
import type { Facing, Preview, Route } from './types'

let lobbyCount = 0

export async function openPreview({
  camera = false,
  facing = 'front'
}: { camera?: boolean; facing?: Facing } = {}): Promise<Preview> {
  if (!native) throw new Error('No media module in this build')
  const sid = 'lobby:' + ++lobbyCount
  const levels = emitter<[number]>()
  const routes = emitter<[Route, Route[]]>()
  let state = native.getRoute()
  let releaseCamera: (() => void) | null = null
  let closed = false
  await perf.span('lobby mic-open', () => worklet.request({ type: 'mic-open', sid }))
  let firstLevel = true
  const offLevel = worklet.on('level', (header) => {
    if (header.sid !== sid) return
    if (firstLevel) {
      firstLevel = false
      perf.mark('lobby first level')
    }
    levels.emit(header.level)
  })
  const releaseAudio = await holdAudio((frames) => {
    if (!closed) worklet.post({ type: 'mic', sid, encode: false }, frames)
  })
  state = native.getRoute()
  const offRoute = onNativeRoute((next) => {
    state = next
    routes.emit(routeOf(next.route), next.routes.map(routeOf))
  })
  if (camera) releaseCamera = await holdCamera(null, facing, undefined, { effect: true })

  const preview: Preview & { _hand(): void } = {
    onLevel: levels.on,
    camera: () => releaseCamera !== null,
    facing: () => facingNow(),
    async setCamera(on: boolean) {
      if (on && !releaseCamera) {
        releaseCamera = await holdCamera(null, facingNow(), undefined, { effect: true })
      }
      if (!on && releaseCamera) {
        releaseCamera()
        releaseCamera = null
      }
      return releaseCamera !== null
    },
    flip: () => flipCamera(),
    route: () => routeOf(state.route),
    routes: () => state.routes.map(routeOf),
    async setRoute(route: Route) {
      await native!.setRoute(route)
    },
    onRoute: routes.on,
    close() {
      if (closed) return
      closed = true
      offLevel()
      offRoute()
      worklet.post({ type: 'mic-close', sid })
      releaseCamera?.()
      releaseCamera = null
      releaseAudio()
    },
    _hand() {
      preview.close()
    }
  }
  return preview
}
