import * as client from './client'
import * as settings from '../store/settings'
import * as bus from '../worker/bus'
import { getRoom } from '../store/rooms'
import { getMe } from '../store/me'
import { createTranscriber, type Segment } from './transcriber'
import { base64Of, RATE, toWhisper } from './pcm'
import { hasModel, historyOf, language, picked, remember, transcribing } from './state'
import { ask, hold, newId, noModelError, ready, release } from './worklet'

const PIECE_S = 25

export async function transcribe(pcm: Int16Array, terms: string[] = []) {
  hold()
  try {
    if (!(await ready('asr'))) throw noModelError()
    const id = newId('asr')
    const frame = await ask(id, {
      t: 'transcribe',
      id,
      pcm: base64Of(pcm),
      language: language(),
      terms
    })
    const model = picked('asr')?.id
    if (model && !historyOf()[model]?.ran) remember(model, { ran: true })
    return {
      text: String(frame.text ?? ''),
      segments: Array.isArray(frame.segments) ? frame.segments : [],
      ms: Number(frame.ms) || 0,
      language: String(frame.language ?? '')
    }
  } finally {
    release()
  }
}

export async function transcribeSamples(samples: Float32Array | Int16Array, rate: number) {
  hold()
  try {
    if (!(await ready('asr'))) throw noModelError()
    const pcm = await toWhisper(samples, rate)
    const parts: string[] = []
    const step = PIECE_S * RATE
    for (let from = 0; from < pcm.length; from += step) {
      const result = await transcribe(pcm.subarray(from, from + step))
      if (result.text.trim()) parts.push(result.text.trim())
    }
    return parts.join(' ')
  } finally {
    release()
  }
}

export function prepare() {
  if (!transcribing() || !client.built()) return
  hold()
  ready('asr')
    .then((here) => (here ? ask('load:asr', { t: 'load', kind: 'asr' }) : null))
    .catch(() => {})
    .finally(release)
}

type CallSource = {
  onTalking(fn: (talking: boolean, muted: boolean) => void): () => void
  onSamples?: (fn: (samples: Float32Array) => void, needed?: () => boolean) => () => void
}

export function startCallTranscript({
  roomId,
  callId,
  clock,
  call,
  onSegment
}: {
  roomId: string
  callId: () => string | null
  clock: () => number
  call: CallSource
  onSegment?: (segment: Segment) => void
}) {
  if (getRoom(roomId)?.secure) return { stop: () => Promise.resolve() }
  hold()
  prepare()
  let glossary: string[] = []
  const hints = () => {
    const room = getRoom(roomId)
    const names = [...(room?.members.values() ?? [])].map((member) => member.name)
    return [...new Set([getMe()?.name, ...glossary, ...names].filter((name) => !!name))] as string[]
  }
  const transcriber = createTranscriber({
    clock,
    transcribing: () => transcribing() && hasModel('asr'),
    transcribe: (pcm) => transcribe(pcm, hints()),
    onSegment: (segment) => {
      const id = callId()
      if (id) bus.send({ type: 'add-segment', roomId, callId: id, ...segment })
      onSegment?.(segment)
    }
  })
  let on = transcribing()
  const offs = [
    call.onSamples?.(
      (samples) => transcriber.frame(samples),
      () => transcribing() && hasModel('asr')
    ),
    call.onTalking((talking, muted) => transcriber.talking(talking && !muted)),
    settings.subscribe(() => {
      if (transcribing() && !on) prepare()
      on = transcribing()
    }),
    bus.on((message) => {
      if (
        message.type === 'glossary' &&
        message.roomId === roomId &&
        Array.isArray(message.terms)
      ) {
        glossary = message.terms.filter((term: unknown) => typeof term === 'string')
      }
    })
  ]
  bus.send({ type: 'get-glossary', roomId })
  let stopped: Promise<void> | null = null
  return {
    stop() {
      if (stopped) return stopped
      for (const off of offs) off?.()
      stopped = transcriber.stop().finally(release)
      return stopped
    }
  }
}
