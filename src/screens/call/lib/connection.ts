import { t } from '../../../i18n'
import { CAMERA } from '../../../media/rules'
import { listOf, maybeNumber, numberOf } from './safe'

export type Level = 'good' | 'fair' | 'poor'
export type Route = 'direct' | 'relay' | 'mixed' | 'maybe'
type Holds = 'video' | 'lower' | 'voice' | 'none'
type Nat = 'open' | 'consistent' | 'random'

export type Reading = {
  kind: 'link' | 'test' | 'ping'
  level: Level | null
  rtt: number | null
  lost: number | null
  route: Route | null
  source: 'peers' | 'network' | 'none'
  reasons: string[]
  jitter?: number | null
  rate?: number | null
  need?: number | null
  holds?: Holds | null
  nat?: Nat | null
  tested?: number
  online?: number
  peers?: number
  asked?: number
  answered?: number
  relayed?: number
  links?: number
}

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

export function levelOf(level: unknown): Level | null {
  return level === 'good' || level === 'fair' || level === 'poor' ? level : null
}

export function litOf(level: unknown) {
  const known = levelOf(level)
  return known ? LIT[known] : 0
}

export function wordOf(level: unknown, reading: Reading | null = null) {
  const known = levelOf(level)
  if (known === 'good') return t('Good')
  if (known === 'fair') return t('So-so')
  if (known === 'poor') return t('Poor')
  return reading && reading.kind !== 'link' ? t('Not tested') : t('Checking')
}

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

export function yourRoute(reading: Reading | null, links: unknown[]): Reading | null {
  if (!reading) return reading
  const known = listOf(links).filter((quality) => quality && typeof quality === 'object')
  const relayed = known.filter((quality: any) => quality.relayed === true).length
  if (relayed === 0) return reading
  return { ...reading, route: 'relay', relayed, links: known.length }
}

export function fromTest(test: any): Reading | null {
  if (!test || typeof test !== 'object') return null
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
    nat: test.source === 'peers' ? null : route === 'maybe' ? 'random' : route ? 'open' : null,
    reasons: listOf<string>(test.reasons).filter((reason) => typeof reason === 'string'),
    peers: numberOf(test.peers),
    asked: numberOf(test.asked),
    answered: numberOf(test.answered)
  }
}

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
    return t('The network answered a quick test, with some limits.')
  }
  if (reading.route === 'relay') return t('Not a direct connection: the call goes through a relay.')
  if (reading.route === 'maybe') return t('The network answered a quick test.')
  if (reading.source === 'peers') {
    return t('A direct connection, and the round trip to people here is short.')
  }
  return t('The network answered a quick test.')
}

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
