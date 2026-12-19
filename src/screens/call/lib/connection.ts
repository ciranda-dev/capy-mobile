// The call's connection (12.9, 10.18, 16v), the desktop's renderer/js/views/call/connection.js and
// quality.js without their DOM: what a reading of a link or of the worker's test says, in the
// desktop's words. The numbers come from the worker, which measures each connection on this device
// (workers/lib/quality.js); none is shown on a card as a number (13.9), except the lobby's Details
// line, which shows only what the test measured (16v).
//
// The test before a call has two shapes. Capy 1.0.12's worker runs a test that looks like a call
// (probe.js, quality.js ofProbe): a few seconds of the call's own datagrams, at the rates this phone
// says it sends (`SHAPE`), to the people of the room online, who send them back; with nobody to test
// with it measured nothing and says so (source 'none', level null: "Not tested"). The worker before
// it (1.0.12-rc.4, quality.js ofTest) pings a few of the network's DHT nodes and times the
// connections to people here: that says whether the network answers and how long the round trip
// is, never how video will go, so its words say only that (the desktop's own words for it).
import { t } from '../../../i18n'
import { CAMERA } from '../../../media/rules'
import { listOf, maybeNumber, numberOf } from './safe'

export type Level = 'good' | 'fair' | 'poor'
export type Route = 'direct' | 'relay' | 'mixed' | 'maybe'
type Holds = 'video' | 'lower' | 'voice' | 'none'
type Nat = 'open' | 'consistent' | 'random'

export type Reading = {
  // 'link': the call's reading of one link; 'test': the test that looks like a call (1.0.12);
  // 'ping': an older worker's quick test (DHT pings, the round trip to people connected)
  kind: 'link' | 'test' | 'ping'
  level: Level | null
  rtt: number | null
  lost: number | null
  route: Route | null
  source: 'peers' | 'network' | 'none'
  reasons: string[]
  jitter?: number | null
  rate?: number | null // bits a second that got through (the worse way)
  need?: number | null // bits a second the call needs at its best
  holds?: Holds | null // which of the call's qualities that rate carries
  nat?: Nat | null
  tested?: number
  online?: number
  peers?: number
  asked?: number
  answered?: number
  relayed?: number // your own reading: how many of your links go through a relay (yourRoute)
  links?: number
}

// What the test sends (16v): this phone's own call, so the worker tests what it really sends. The
// voice: the codec worklet's Opus at 32 kbit/s (src/media/worklet/index.js 'mic-open', which the
// call opens without a bitrate of its own); the camera: its ladder at its best, start and lowest
// and its frames a second (src/media/rules.ts CAMERA, the rates src/media/call.ts encodes with).
// The burst's length is the worker's own (no `ms`), as the desktop sends it
export const SHAPE = {
  audio: 32000,
  video: CAMERA.bitrate,
  start: CAMERA.start,
  min: CAMERA.min,
  fps: CAMERA.fps
}

const LIT: Record<Level, number> = { good: 4, fair: 2, poor: 1 }
const ROUTES: Route[] = ['direct', 'relay', 'mixed', 'maybe']
const HOLDS: Holds[] = ['video', 'lower', 'voice', 'none']
const NATS: Nat[] = ['open', 'consistent', 'random']

const finite = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null
const oneOf = <T extends string>(value: unknown, all: T[]): T | null =>
  all.includes(value as T) ? (value as T) : null

// A level a peer's reading may name: anything else (an unknown word, an object) is no level
export function levelOf(level: unknown): Level | null {
  return level === 'good' || level === 'fair' || level === 'poor' ? level : null
}

// How many of the four bars are lit
export function litOf(level: unknown) {
  const known = levelOf(level)
  return known ? LIT[known] : 0
}

// A level's word: Good, So-so or Poor. Nothing known yet reads as Checking, and a test that came
// back having measured nothing (nobody to test with) as Not tested
export function wordOf(level: unknown, reading: Reading | null = null) {
  const known = levelOf(level)
  if (known === 'good') return t('Good')
  if (known === 'fair') return t('So-so')
  if (known === 'poor') return t('Poor')
  return reading && reading.kind !== 'link' ? t('Not tested') : t('Checking')
}

// A call's reading of a link (workers/lib/quality.js), as a card shows it
export function fromLink(quality: any): Reading | null {
  if (!quality || typeof quality !== 'object') return null
  const known = Number.isFinite(quality.rtt) || numberOf(quality.frames) > 0
  return {
    kind: 'link',
    level: levelOf(quality.level),
    rtt: maybeNumber(quality.rtt),
    lost: maybeNumber(quality.lost),
    route: known ? (quality.relayed ? 'relay' : 'direct') : null,
    source: 'peers',
    reasons: listOf<string>(quality.reasons)
  }
}

// Your own reading is the worst of your links, and its route is that one link's: the route of all
// of them goes on it, so it never says direct while another link goes through a relay (the
// desktop's yourRoute). `links`: the qualities of your links, one per person
export function yourRoute(reading: Reading | null, links: unknown[]): Reading | null {
  if (!reading) return reading
  const known = listOf(links).filter((quality) => quality && typeof quality === 'object')
  const relayed = known.filter((quality: any) => quality.relayed === true).length
  if (relayed === 0) return reading
  return { ...reading, route: 'relay', relayed, links: known.length }
}

// The worker's test before a call ('connection-test'), either shape, as the card shows it
export function fromTest(test: any): Reading | null {
  if (!test || typeof test !== 'object') return null
  // 1.0.12's test that looks like a call says how many people took it and whether it measured
  // with them ('peers') or with nobody ('none'); the older quick test says 'peers' or 'network'
  const callShaped = test.source === 'none' || 'tested' in test || 'holds' in test
  if (callShaped) {
    return {
      kind: 'test',
      level: levelOf(test.level),
      source: test.source === 'peers' ? 'peers' : 'none',
      tested: numberOf(test.tested),
      online: numberOf(test.online),
      lost: finite(test.lost),
      jitter: finite(test.jitter),
      rate: finite(test.rate),
      need: finite(test.need),
      holds: oneOf(test.holds, HOLDS),
      rtt: finite(test.rtt),
      route: oneOf(test.route, ROUTES),
      nat: oneOf(test.nat, NATS),
      relayed: numberOf(test.relayed),
      reasons: listOf<string>(test.reasons).filter((reason) => typeof reason === 'string'),
      asked: numberOf(test.asked),
      answered: numberOf(test.answered)
    }
  }
  const route = oneOf(test.route, ['direct', 'relay', 'maybe'] as Route[])
  return {
    kind: 'ping',
    level: levelOf(test.level),
    rtt: finite(test.rtt),
    lost: finite(test.lost),
    route,
    source: test.source === 'peers' ? 'peers' : 'network',
    // what the older test knew of this network's NAT, from the route it guessed with nobody
    // connected: 'maybe' is a NAT that may need a relay, 'direct' one that lets links through
    nat: test.source === 'peers' ? null : route === 'maybe' ? 'random' : route ? 'open' : null,
    reasons: listOf<string>(test.reasons).filter((reason) => typeof reason === 'string'),
    peers: numberOf(test.peers),
    asked: numberOf(test.asked),
    answered: numberOf(test.answered)
  }
}

// One plain line on what the reading means (the Insights tab's cards). `me`: it is your own
// connection. Your card while you're alone in a call is the test's, and says what the lobby says
export function explain(
  reading: Reading | null,
  { me = false }: { me?: boolean; alone?: boolean } = {}
) {
  if (reading && reading.kind !== 'link') return explainLobby(reading)
  if (!reading || !reading.level) return t('Measuring the connection…')
  const why = reading.reasons
  if (reading.level === 'poor' || reading.level === 'fair') {
    if (why.includes('loss')) return t('Audio is getting lost, so voices may cut out.')
    if (why.includes('video')) return t('Video is getting lost, so the picture may freeze.')
    if (why.includes('rtt')) return t('The round trip is long, so voices may lag.')
    if (why.includes('jitter')) return t('Audio arrives unevenly, so voices may stutter.')
  }
  if (reading.route === 'relay') {
    if (
      me &&
      numberOf(reading.relayed) > 0 &&
      numberOf(reading.relayed) < numberOf(reading.links)
    ) {
      return t('Some of your links go through a relay, so voices may lag a little.')
    }
    return t('Not a direct connection, so voices may lag a little.')
  }
  return me ? t('A direct connection to everyone.') : t('A direct connection to you.')
}

// The lobby's line (16v): what the test measured, what to expect and what to change. Only what was
// counted gets a verdict; with nobody to test with it says what the network itself knows (its
// NAT), never a level it didn't measure
export function explainLobby(reading: Reading | null) {
  if (!reading) return t('Measuring the connection…')
  if (reading.kind === 'ping') return explainPing(reading)
  const why = reading.reasons
  if (why.includes('offline')) return t('Capy can’t reach the network. Check your connection.')
  if (!reading.level) return untested(reading)
  if (reading.level === 'poor') {
    if (reading.holds === 'none') return t('Almost nothing got through. Check your connection.')
    if (reading.holds === 'voice') return t('Only voice gets through: turn the camera off.')
    if (why.includes('loss')) {
      return t('Too much got lost: video will freeze and voices may cut out. Turn the camera off.')
    }
    if (why.includes('jitter')) return t('The test arrived very unevenly, so voices may cut out.')
    return t('The round trip is very long, so people may talk over each other.')
  }
  if (reading.level === 'fair') {
    if (why.includes('loss')) {
      return t('Some of the test got lost: video may stutter. Turning the camera off helps.')
    }
    if (why.includes('rate')) {
      return t('Not all of the video got through: the call will send it at a lower quality.')
    }
    if (why.includes('jitter')) return t('The test arrived unevenly, so voices may lag a little.')
    return t('The round trip is long, so voices may lag.')
  }
  if (reading.route === 'relay') return t('Through a relay. Voice and video should be smooth.')
  if (reading.route === 'mixed') {
    return t('Some links go through a relay. Voice and video should be smooth.')
  }
  return t('Direct to people here. Voice and video should be smooth.')
}

// What a test that measured nothing says: why, and what the network itself knows
function untested(reading: Reading) {
  const why = reading.reasons
  if (why.includes('old')) return t('People here have an older Capy, so no call could be tested.')
  if (why.includes('busy')) return t('People here couldn’t take a test just now. Try again soon.')
  if (reading.nat === 'random') {
    return t('Nobody here to test with. Your network may need a relay for calls.')
  }
  if (reading.nat) return t('Nobody here to test with. Your network lets direct links through.')
  return t('Nobody here to test with yet.')
}

// The older worker's quick test (DHT pings and the round trip to people connected): it sent
// nothing a call sends, so it says only what it timed, as the desktop said it for that test
function explainPing(reading: Reading) {
  if (!reading.level) return untested(reading)
  if (reading.level === 'poor') {
    return reading.source === 'network'
      ? t('The network is not answering. Check your connection.')
      : t('Voices may lag or cut out on this connection.')
  }
  if (reading.level === 'fair') {
    if ((reading.lost ?? 0) > 0) return t('A quick test got no answer to some of what it sent.')
    if (reading.reasons.includes('rtt')) {
      return t('The round trip to people here is long, so voices may lag.')
    }
    // the network's own status said it is limited (network.js)
    return t('The network answered a quick test, with some limits.')
  }
  if (reading.route === 'relay') return t('Not a direct connection: the call goes through a relay.')
  if (reading.route === 'maybe') return t('The network answered a quick test.')
  if (reading.source === 'peers') {
    return t('A direct connection, and the round trip to people here is short.')
  }
  return t('The network answered a quick test.')
}

// The lobby's Details line (16v): only what the test that looks like a call measured, each fact
// once: the loss, the jitter and the rate that got through (the worse way's), the round trip, and
// the path. '' when it measured nothing (and for the older quick test, whose round trip may be to
// DHT nodes anywhere in the world)
export function detailsOf(reading: Reading | null) {
  if (!reading || reading.kind !== 'test') return ''
  const facts: string[] = []
  if (reading.source === 'peers') {
    const lost = finite(reading.lost)
    const jitter = finite(reading.jitter)
    const rate = finite(reading.rate)
    if (lost !== null) facts.push(t('Loss {value}%', { value: fixed(lost, 1) }))
    if (jitter !== null) facts.push(t('Jitter {value} ms', { value: Math.round(jitter) }))
    if (rate !== null) facts.push(t('{value} Mbps', { value: fixed(rate / 1e6, 2) }))
  }
  if (reading.rtt !== null) {
    facts.push(t('Round trip {value} ms', { value: Math.round(reading.rtt) }))
  }
  if (reading.route === 'direct') facts.push(t('Direct'))
  else if (reading.route === 'relay') facts.push(t('Relay|route'))
  else if (reading.route === 'mixed') facts.push(t('Direct and relay'))
  return facts.join(' · ')
}

function fixed(value: number, digits: number) {
  const out = value.toFixed(digits)
  return digits > 0 ? out.replace(/\.?0+$/, '') || '0' : out
}

// What a tile's signal says (quality.js labelOf), for VoiceOver / TalkBack: never colour only
export function signalLabel(reading: any, me = false) {
  const level = levelOf(reading?.level)
  if (!level) return ''
  if (me) {
    if (level === 'good') return t('Your connection is good')
    if (level === 'fair') return t('Your connection is so-so')
    return t('Your connection is poor')
  }
  if (level === 'good') return t('Connection is good')
  if (level === 'fair') return t('Connection is so-so')
  return t('Connection is poor')
}

// Why the connection is like this, in words (quality.js whyOf): a tap on a tile's signal
export function whyOf(reading: any) {
  if (!reading) return ''
  const words: Record<string, () => string> = {
    rtt: () => t('Long round trip'),
    loss: () => t('Audio is getting lost'),
    video: () => t('Video is getting lost'),
    jitter: () => t('The audio is uneven'),
    relay: () => t('Not a direct connection')
  }
  const reasons = listOf(reading.reasons)
    .map((reason) =>
      typeof reason === 'string' && Object.hasOwn(words, reason) ? words[reason]() : ''
    )
    .filter(Boolean)
  if (reasons.length > 0) return reasons.join(' · ')
  return signalLabel(reading)
}
