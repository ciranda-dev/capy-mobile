// A PDF presented in the call (11.18), the desktop's renderer/js/views/call/deck.js. Watching: the
// worker's view of the presentation ('deck'), the pages this phone asks the presenter for
// ('deck-want', the one on screen first), the pictures that come back ('deck-page', a JPEG each,
// kept up to KEEP), and following the presenter or looking ahead and back. Presenting (0.0.11): a
// PDF picked with the system's document picker is read by the PDF worklet (src/pdf: capy-worker's
// PDF worker, PDFium compiled to WebAssembly, in a worklet of its own that holds nothing else and is
// terminated when an answer is late), never by the main worker: this phone asks it for its own
// pages and for those somebody in the call wants ('deck-want'), and hands those to the main worker
// ('deck-send'), as the desktop's window does. Nothing is uploaded or kept: the picker's copy of
// the file is removed once the PDF worklet has read it. Android only (an iPhone's Bare has no
// WebAssembly), never in a secure room, and while Capy is in front: the PDF worklet is suspended in
// the background like the AI's, so presenting stops then.
import { AppState } from 'react-native'
import { File } from 'expo-file-system'
import * as DocumentPicker from 'expo-document-picker'
import * as bus from '../../../worker/bus'
import { createSignal } from './store'
import {
  begin,
  sync,
  turn,
  back,
  wanted,
  reasonText,
  KEEP,
  type DeckState,
  type DeckView
} from '../lib/deckState'
import { numberOf, textOf } from '../lib/safe'
import { getMe } from '../../../store/me'
import { t } from '../../../i18n'
import { opened, PickError } from '../../../lib/picking'
import { pathOf } from '../../chat/lib/files'
import { pdfWorker, available } from '../../../pdf/worklet'
import { LOST } from '../../../pdf/pdfWorker'
import { nameOf } from './calls'
import { toast } from './toast'

const ASK_AGAIN = 5000 // ms before a page that has not come is asked for again
const MAX_PAGES = 5000
const MAX_PICTURE = 16 * 1024 * 1024 // characters of a page's picture as base64

export type Picture = { uri: string; width: number; height: number }

let roomId: string | null = null
let view: DeckView | null = null
let state: DeckState | null = null
let timer: ReturnType<typeof setInterval> | null = null
let holding = false // this phone's document is open in the PDF worklet
let starting = false
const pending = new Map<number, number>()
const pictures = new Map<number, Picture>() // the least recently used first
const drawing = new Map<number, Promise<{ width: number; height: number; data: string }>>()
export const signal = createSignal('deck')

function cleanView(raw: any): DeckView | null {
  if (!raw || typeof raw !== 'object') return null
  const pages = Math.min(MAX_PAGES, Math.max(1, Math.floor(numberOf(raw.pages, 1))))
  return {
    deck: textOf(raw.deck, 200),
    by: textOf(raw.by, 200),
    name: textOf(raw.name, 300),
    mine: raw.mine === true,
    pages,
    page: Math.min(pages, Math.max(1, Math.floor(numberOf(raw.page, 1))))
  }
}

let wired = false
export function init() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.roomId !== roomId || !roomId) return
    if (message.type === 'deck') onView(message.deck)
    else if (message.type === 'deck-page') onPage(message)
    else if (message.type === 'deck-want') onWant(message)
  })
  // the PDF worklet is suspended in the background: a presentation of this phone's stops then
  AppState.addEventListener('change', (next) => {
    if (next !== 'background' || !holding) return
    stop()
    toast(t('You stopped presenting when Capy went to the background.'))
  })
}

// The call you're in: the presentation's messages are that room's
export function follow(id: string | null) {
  if (roomId !== id) drop()
  roomId = id
}

// Whether this phone can present a PDF (its PDF worklet reads one)
export function canPresent() {
  return available()
}

export function presenting() {
  return view?.mine === true
}

function onView(sent: any) {
  const next = cleanView(sent)
  const before = view
  view = next
  if (!next || !next.mine) letGo() // stopped, or somebody else's took its place
  if (next?.mine && !holding) {
    // this phone's own, which it no longer holds (Capy started again): it ends
    if (roomId) bus.send({ type: 'deck-stop', roomId })
    view = null
    state = null
    stopTimer()
    if (before) signal.changed()
    return
  }
  if (!next) {
    state = null
    pictures.clear()
    pending.clear()
    stopTimer()
    if (before) signal.changed()
    return
  }
  // a PDF your other device presents (15.16, item 5) is not `mine`: a worker that tells devices
  // apart says so
  if (!before || before.deck !== next.deck || before.mine !== next.mine) {
    pictures.clear()
    pending.clear()
    state = begin(next)
  } else {
    state = sync(state, next)
  }
  startTimer()
  ensurePages()
  signal.changed()
}

function onPage({ from, deck, page: sent, width, height, data }: any) {
  if (!view || view.mine || !state || view.by !== from || view.deck !== deck) return
  keep(sent, data, width, height)
}

function keep(sent: unknown, data: unknown, width: unknown, height: unknown) {
  if (!view || !state) return
  const page = Number.isInteger(sent) && (sent as number) >= 1 && (sent as number) <= view.pages
  if (!page || typeof data !== 'string' || data.length > MAX_PICTURE) return
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return
  const number = sent as number
  pending.delete(number)
  pictures.delete(number)
  pictures.set(number, {
    uri: 'data:image/jpeg;base64,' + data,
    width: numberOf(width, 0),
    height: numberOf(height, 0)
  })
  for (const old of pictures.keys()) {
    if (pictures.size <= KEEP) break
    if (old === state.page || old === state.shared) continue
    pictures.delete(old)
  }
  ensurePages()
  signal.changed()
}

// A page of this phone's document, from the PDF worklet (once at a time). One that is lost (late:
// the worklet was terminated; or the reader broke) ends the presentation
function draw(page: number) {
  const have = drawing.get(page)
  if (have) return have
  const job = pdfWorker
    .page(page)
    .catch((err) => {
      if (holding && LOST.has(err?.reason)) lost(err.reason)
      throw err
    })
    .finally(() => drawing.delete(page))
  drawing.set(page, job)
  return job
}

// Somebody in the call wants a page of this phone's presentation: drawn by the PDF worklet, handed
// to the main worker, which sends it to the one who asked
function onWant({ from, deck, page }: any) {
  if (!holding || !view?.mine || view.deck !== deck || typeof from !== 'string') return
  if (!Number.isInteger(page) || page < 1 || page > view.pages) return
  draw(page)
    .then((picture) => {
      if (!holding || view?.deck !== deck || !roomId) return
      bus.send({ type: 'deck-send', roomId, to: from, deck, page, ...picture })
    })
    .catch(() => {}) // not drawn: whoever asked asks again later
}

// Asks for the pages this person is missing, the one on screen first: of the presenter, or of
// the PDF worklet when the presentation is this phone's own
function ensurePages() {
  if (!view || !state || !roomId) return
  const now = Date.now()
  for (const page of wanted(state, (p) => pictures.has(p))) {
    const asked = pending.get(page)
    if (asked && now - asked < ASK_AGAIN) continue
    pending.set(page, now)
    if (!view.mine) {
      bus.send({ type: 'deck-want', roomId, page })
      continue
    }
    const deck = view.deck
    draw(page)
      .then((picture) => {
        if (view?.deck === deck) keep(page, picture.data, picture.width, picture.height)
      })
      .catch(() => pending.delete(page))
  }
}

function startTimer() {
  if (timer) return
  timer = setInterval(ensurePages, 2000)
}

function stopTimer() {
  if (timer) clearInterval(timer)
  timer = null
}

export function go(delta: number) {
  if (!state) return
  const step = turn(state, state.page + delta)
  state = step.state
  // the presenter turns the page for everyone
  if (step.go !== null && roomId) bus.send({ type: 'deck-go', roomId, page: step.go })
  ensurePages()
  signal.changed()
}

export function comeBack() {
  if (!state) return
  state = back(state)
  ensurePages()
  signal.changed()
}

// Present a PDF: the system's document picker, then the PDF worklet opens it and the call hears
// of it. The picker's copy goes once the worklet has read it (or gave up), and what went wrong is
// said in a toast
export async function present() {
  const room = roomId
  if (!room || starting || !available()) return
  starting = true
  let asset: any = null
  try {
    const result: any = await opened(
      'pdf picker',
      () =>
        DocumentPicker.getDocumentAsync({
          type: 'application/pdf',
          multiple: false,
          copyToCacheDirectory: true
        }),
      () => t('Capy couldn’t open your files. Try again.')
    )
    asset = result && !result.canceled ? result.assets?.[0] : null
    if (!asset || roomId !== room) return
    letGo()
    const doc = await pdfWorker.open(pathOf(asset.uri), asset.name)
    if (roomId !== room) {
      pdfWorker.close()
      return
    }
    holding = true
    bus.send({ type: 'deck-start', roomId: room, name: doc.name, pages: doc.pages })
  } catch (err: any) {
    if (err instanceof PickError) toast(err.message)
    else toast(t(reasonText(err?.reason)))
  } finally {
    starting = false
    if (asset) {
      try {
        new File(asset.uri).delete()
      } catch {}
    }
  }
}

// The PDF worklet was terminated or went (a page too slow, a reader that broke): the document went
// with it, so this presentation ends for everyone, and the presenter hears why
function lost(reason: string) {
  stop()
  toast(
    reason === 'late'
      ? t('A page of that PDF took too long to draw, so Capy stopped presenting it.')
      : t('Capy couldn’t read that PDF any more, so it stopped presenting it.')
  )
}

// This phone's document goes: the PDF worklet is terminated
function letGo() {
  if (!holding && !pdfWorker.running) return
  holding = false
  drawing.clear()
  pdfWorker.close()
}

// The presenter stops: it ends for everyone
export function stop() {
  const room = roomId
  letGo()
  if (room && view?.mine) bus.send({ type: 'deck-stop', roomId: room })
}

// Who presents, as the call says it: "You" for this phone's own, "You (other device)" for a PDF your
// other device presents (15.16: it comes from your own identity key, and it is not this phone's),
// and a name for anyone else
export function presenterOf(roomId: string | null, by: string, mine = false) {
  if (mine) return t('You')
  const me = getMe()
  return me && by === me.key ? t('You (other device)') : nameOf(roomId, by)
}

export function deckNow() {
  if (!view || !state) return null
  return { view, state, picture: pictures.get(state.page) || null }
}

export function drop() {
  letGo()
  view = null
  state = null
  pictures.clear()
  pending.clear()
  stopTimer()
  signal.changed()
}
