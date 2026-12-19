// Where the person was when the language changed, so the app comes back there in the new language
// (0.0.2, item 6): the screens open (React Navigation's state, given back as the new navigator's
// initialState, the docs' "state persistence") and how far each Settings page was scrolled. A
// language of the same direction redraws the app at once (App.tsx keys the navigator on the
// language): the place is kept in memory. One that turns the layout's direction (Arabic) reloads
// the JavaScript (i18n.ts): the place goes into the settings file, plain route names only (no
// params: nothing of a room or a person), and the next start takes it once, if it's fresh.
import * as settings from '../store/settings'

type Route = { name: string; params?: object; state?: Place }
type Place = { index?: number; routes: Route[] }
type Kept = { gate: string; state: Place | null; scroll: Record<string, number>; at: number }

const KEY = 'languagePlace'
const FRESH_MS = 60 * 1000 // a reload takes seconds; an older place is from another time

let kept: Kept | null = null
let scrolls: Record<string, number> = {}
let gateNow = '' // the navigator's gate ('app' or 'onboarding'), as it last drew

export function noteGate(gate: string) {
  gateNow = gate
}

// A Settings page's scroll, as it changes (Page.tsx)
export function noteScroll(route: string, y: number) {
  scrolls[route] = Math.max(0, Math.round(y))
}

// The scroll a page had when the language changed: once, then it's forgotten
export function takeScroll(route: string): number | undefined {
  const y = kept?.scroll[route]
  if (kept && y !== undefined) delete kept.scroll[route]
  return y
}

// React Navigation's own keys for a nested navigator's screen (the tabs' choice is in the nested
// state already): not anything of a room or a person
const NESTED = new Set(['screen', 'initial', 'merge', 'pop', 'path'])
function ownParams(params: any) {
  if (!params || typeof params !== 'object') return []
  return Object.keys(params).filter(
    (key) =>
      !NESTED.has(key) &&
      !(key === 'params' && (!params.params || Object.keys(params.params).length === 0))
  )
}

// The routes and the tabs' choice, as React Navigation's state has them; with `plain`, no params,
// and the stack cut before the first route that had any of its own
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

// Before the app redraws in a language of the same direction (App.tsx)
export function keepPlace(state: unknown) {
  const place = stripped(state, false)
  kept = place ? { gate: gateNow, state: place, scroll: { ...scrolls }, at: Date.now() } : null
}

// Before the JavaScript reloads for a language that turns the direction (i18n.ts's onReload)
export function savePlace(state: unknown) {
  const place = stripped(state, true)
  if (!place) return
  const at = Date.now()
  settings.set(KEY, { gate: gateNow, state: place, scroll: { ...scrolls }, at }, { quiet: true })
}

// What the navigator opens with (Navigator.tsx, once per mount): the place kept for this gate, in
// memory or saved before a reload, if any; once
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
  kept.state = null // the scrolls stay for the pages that open now (takeScroll)
  scrolls = {}
  return state
}
