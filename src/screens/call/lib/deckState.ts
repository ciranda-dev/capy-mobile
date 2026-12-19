// What one person sees of a presentation (11.18), the desktop's renderer/js/views/call/
// deck-state.js: the presenter's page is `shared`; a person looks at `page`, which is the shared
// one while they follow it and anything else once they look ahead or back; turning to the shared
// page again follows it again. Since 0.0.11 the phone presents too (its worker reads the PDF, as a
// computer's does since 1.0.21), and the rules are the desktop's whole.
export const LOOK_AHEAD = 2 // pages asked for in advance, beyond the one on screen
export const KEEP = 40 // pages kept as pictures

export type DeckView = {
  deck: string
  pages: number
  page: number
  mine: boolean
  by: string
  name: string
}
export type DeckState = {
  deck: string
  pages: number
  shared: number
  mine: boolean
  page: number
  following: boolean
}

export function begin(view: DeckView): DeckState {
  return {
    deck: view.deck,
    pages: view.pages,
    shared: view.page,
    mine: view.mine,
    page: view.page,
    following: true
  }
}

export function sync(state: DeckState | null, view: DeckView): DeckState {
  if (!state || state.deck !== view.deck) return begin(view)
  const next = { ...state, pages: view.pages, shared: view.page, mine: view.mine }
  if (next.mine || next.following) next.page = view.page
  else if (next.page === view.page) next.following = true
  next.page = clamp(next.page, next.pages)
  return next
}

export function turn(state: DeckState, page: number) {
  const to = clamp(page, state.pages)
  if (state.mine) {
    return { state: { ...state, page: to, shared: to }, go: to === state.shared ? null : to }
  }
  return { state: { ...state, page: to, following: to === state.shared }, go: null }
}

export function back(state: DeckState): DeckState {
  return { ...state, page: state.shared, following: true }
}

// The pages to have, the one on screen first: what a person asks the presenter for
export function wanted(state: DeckState, has: (page: number) => boolean) {
  const order = [state.page, state.shared]
  for (let i = 1; i <= LOOK_AHEAD; i++) order.push(state.page + i)
  order.push(state.page - 1)
  const seen = new Set<number>()
  return order.filter((page) => {
    if (page < 1 || page > state.pages || seen.has(page) || has(page)) return false
    seen.add(page)
    return true
  })
}

function clamp(page: number, pages: number) {
  return Math.min(Math.max(1, Math.round(page)), pages)
}

// Why the PDF worklet couldn't open a PDF, as the desktop says it (renderer/js/views/call/deck.js
// REASONS; capy-worker's lib/pdf.js reasons, and 'late': it didn't answer in time and was
// terminated): the English text, which the view puts through t()
const REASONS: Record<string, string> = {
  'not-pdf': 'That file is not a PDF.',
  'too-big': 'That PDF is too big to present.',
  password: 'Capy can’t present a PDF that needs a password.',
  unreadable: 'Capy couldn’t open that PDF.',
  unavailable: 'This device can’t present a PDF.',
  late: 'That PDF took too long to read, so Capy stopped reading it.'
}

export function reasonText(reason: unknown): string {
  return typeof reason === 'string' && Object.hasOwn(REASONS, reason)
    ? REASONS[reason]
    : REASONS.unreadable
}
