import * as settings from '../store/settings'

type Route = { name: string; params?: object; state?: Place }
type Place = { index?: number; routes: Route[] }
type Kept = { gate: string; state: Place | null; scroll: Record<string, number>; at: number }

const KEY = 'languagePlace'
const FRESH_MS = 60 * 1000

let kept: Kept | null = null
let scrolls: Record<string, number> = {}
let gateNow = ''

export function noteGate(gate: string) {
  gateNow = gate
}

export function noteScroll(route: string, y: number) {
  scrolls[route] = Math.max(0, Math.round(y))
}

export function takeScroll(route: string): number | undefined {
  const y = kept?.scroll[route]
  if (kept && y !== undefined) delete kept.scroll[route]
  return y
}

const NESTED = new Set(['screen', 'initial', 'merge', 'pop', 'path'])
function ownParams(params: any) {
  if (!params || typeof params !== 'object') return []
  return Object.keys(params).filter(
    (key) =>
      !NESTED.has(key) &&
      !(key === 'params' && (!params.params || Object.keys(params.params).length === 0))
  )
}

function stripped(state: any, plain: boolean): Place | null {
  if (!state || !Array.isArray(state.routes)) return null
  const routes: Route[] = []
  for (const route of state.routes) {
    if (typeof route?.name !== 'string') break
    const hasParams = ownParams(route.params).length > 0
    if (plain && hasParams) break
    const out: Route = { name: route.name }
    if (!plain && hasParams) out.params = route.params
    const inner = route.state ? stripped(route.state, plain) : null
    if (inner) out.state = inner
    routes.push(out)
  }
  if (routes.length === 0) return null
  const index = Math.min(Math.max(0, Number(state.index) || 0), routes.length - 1)
  return { index, routes }
}

export function keepPlace(state: unknown) {
  const place = stripped(state, false)
  kept = place ? { gate: gateNow, state: place, scroll: { ...scrolls }, at: Date.now() } : null
}

export function savePlace(state: unknown) {
  const place = stripped(state, true)
  if (!place) return
  const at = Date.now()
  settings.set(KEY, { gate: gateNow, state: place, scroll: { ...scrolls }, at }, { quiet: true })
}

export function takePlace(gate: string): Place | undefined {
  const saved = settings.get(KEY)
  if (saved) settings.set(KEY, null, { quiet: true })
  if (!kept && saved && typeof saved === 'object' && Date.now() - Number(saved.at) < FRESH_MS) {
    const state = stripped(saved.state, true)
    if (state) {
      kept = {
        gate: String(saved.gate),
        state,
        scroll: saved.scroll && typeof saved.scroll === 'object' ? saved.scroll : {},
        at: Number(saved.at)
      }
    }
  }
  if (!kept || kept.gate !== gate || !kept.state) {
    kept = null
    return undefined
  }
  const state = kept.state
  kept.state = null
  scrolls = {}
  return state
}
