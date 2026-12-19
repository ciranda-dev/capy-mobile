/* global __DEV__ */
import { File, Paths } from 'expo-file-system'
import { MODEL, download } from './index'
import { downloaded, measure, picked } from './state'
import { pick, refresh, stop, unload } from './worklet'
import { transcribe, transcribeSamples } from './voice'
import { writeMinutes } from './jobs'
import { createTranscriber, type Segment } from './transcriber'
import { Decimator } from './pcm'

const REQUEST = 'capy-ai-test.txt'
const WAV = 'capy-ai-test.wav'
const RESULT = 'capy-ai-test-result.json'
const FRAME = 960

function readWav(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('not a WAV file')
  let at = 12
  let rate = 0
  let channels = 0
  let bits = 0
  let data: Int16Array | null = null
  while (at + 8 <= bytes.length) {
    const id = tag(at)
    const size = view.getUint32(at + 4, true)
    const body = at + 8
    if (id === 'fmt ') {
      channels = view.getUint16(body + 2, true)
      rate = view.getUint32(body + 4, true)
      bits = view.getUint16(body + 14, true)
    } else if (id === 'data') {
      const length = Math.min(size, bytes.length - body)
      const copy = bytes.slice(body, body + length - (length % 2))
      data = new Int16Array(copy.buffer)
    }
    at = body + size + (size % 2)
  }
  if (!data || bits !== 16 || !rate) throw new Error('needs 16-bit PCM')
  const mono = new Float32Array(Math.floor(data.length / channels))
  for (let i = 0; i < mono.length; i++) mono[i] = data[i * channels] / 0x8000
  return { rate, samples: mono }
}

function rms(frame: Float32Array) {
  let sum = 0
  for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i]
  return Math.sqrt(sum / frame.length)
}

async function run(request: string) {
  const steps: { at: number; step: string; [key: string]: any }[] = []
  const result: any = { request, platform: null, steps }
  const mark = (step: string, extra: Record<string, any> = {}) => {
    const entry = { at: Date.now(), step, ...extra }
    steps.push(entry)
    console.log('ai test:', JSON.stringify(entry))
    write()
  }
  const write = () => {
    try {
      new File(Paths.document, RESULT).write(JSON.stringify(result, null, 2))
    } catch {}
  }
  try {
    const { Platform } = require('react-native')
    result.platform = `${Platform.OS} ${Platform.Version}`
    const wav = readWav(new File(Paths.document, WAV).bytesSync())
    mark('wav', { rate: wav.rate, seconds: wav.samples.length / wav.rate })

    mark('worklet-start')
    await refresh()
    const phone = await measure()
    mark('status', { asr: picked('asr')?.id || null, phone })
    const wanted = /model=([A-Z0-9_]+)/.exec(request)?.[1] || picked('asr')?.id || MODEL.id
    if (!downloaded('asr').includes(wanted) && /download/.test(request)) {
      mark('download-start', { model: wanted })
      await download('asr', wanted)
      mark('download-done', { model: wanted })
    }
    if (!downloaded('asr').includes(wanted)) throw new Error('No model on this phone')
    pick('asr', wanted)

    mark('voice-start')
    const started = performance.now()
    const text = await transcribeSamples(wav.samples, wav.rate)
    mark('voice-done', { ms: performance.now() - started, text })

    let samples = wav.samples
    if (wav.rate !== 48000) throw new Error('the call path needs a 48 kHz WAV')
    const segments: (Segment & { whisperMs: number; wallMs: number })[] = []
    let callStart = 0
    let decimateMs = 0
    const times: number[] = []
    const transcriber = createTranscriber({
      clock: () => performance.now() - callStart,
      transcribing: () => true,
      transcribe: async (pcm) => {
        const at = performance.now()
        const out = await transcribe(pcm)
        times.push(out.ms, performance.now() - at)
        return out
      },
      onSegment: (segment) => {
        const [whisperMs, wallMs] = times.splice(0, 2)
        segments.push({ ...segment, whisperMs, wallMs })
        mark('segment', { ...segment, whisperMs, wallMs })
      }
    })
    const probe = new Decimator()
    const probeAt = performance.now()
    for (let from = 0; from + FRAME <= samples.length; from += FRAME) {
      probe.push(samples.subarray(from, from + FRAME))
    }
    decimateMs = performance.now() - probeAt
    mark('call-start', { decimateMs, pieces: Math.floor(samples.length / FRAME) })
    callStart = performance.now()
    let speech = 0
    let quiet = 0
    let talking = false
    await new Promise<void>((resolve) => {
      let from = 0
      const timer = setInterval(() => {
        const due = Math.floor((performance.now() - callStart) / 20)
        while (from / FRAME < due && from + FRAME <= samples.length) {
          const piece = samples.slice(from, from + FRAME)
          from += FRAME
          transcriber.frame(piece)
          const loud = rms(piece) > 0.01
          speech = loud ? speech + 1 : 0
          quiet = loud ? 0 : quiet + 1
          if (!talking && speech >= 3) transcriber.talking((talking = true))
          else if (talking && quiet >= 15) transcriber.talking((talking = false))
        }
        if (from + FRAME > samples.length) {
          clearInterval(timer)
          resolve()
        }
      }, 20)
    })
    if (talking) transcriber.talking(false)
    await transcriber.stop()
    mark('call-done', { segments: segments.length, text: segments.map((s) => s.text).join(' ') })
    samples = new Float32Array(0)

    if (/\bllm\b|llm=/.test(request)) {
      const llm = /llm=([A-Z0-9_]+)/.exec(request)?.[1] || picked('llm')?.id || null
      if (llm && !downloaded('llm').includes(llm) && /download-llm/.test(request)) {
        mark('llm-download-start', { model: llm })
        await download('llm', llm)
        mark('llm-download-done', { model: llm })
      }
      if (!llm || !downloaded('llm').includes(llm)) throw new Error('No LLM on this phone')
      pick('llm', llm)
      const before = await measure()
      mark('minutes-start', {
        model: llm,
        footprint: before?.footprint,
        allowance: before?.allowance
      })
      const at = performance.now()
      const words = segments.length ? segments : [{ startMs: 0, endMs: 1000, text }]
      const { minutes } = await writeMinutes(
        words.map((segment) => ({ name: 'Ana', startMs: segment.startMs, text: segment.text })),
        ['Ana']
      ).promise
      const end = await measure()
      mark('minutes-done', {
        ms: performance.now() - at,
        footprint: end?.footprint,
        allowance: end?.allowance,
        summary: minutes?.summary
      })
      await unload('llm')
      const after = await measure()
      mark('llm-unloaded', { footprint: after?.footprint, allowance: after?.allowance })
    }
    await stop()
    mark('worklet-stopped')
  } catch (err: any) {
    mark('error', { message: String(err?.message ?? err) })
  }
}

if (__DEV__) {
  let busy = false
  setInterval(() => {
    if (busy) return
    try {
      const file = new File(Paths.document, REQUEST)
      if (!file.exists) return
      const text = file.textSync().trim()
      const tries = Number(/tries=(\d+)/.exec(text)?.[1] || 0)
      if (tries >= 3) return file.delete()
      const request = text.replace(/\s*tries=\d+/, '')
      file.write(`${request} tries=${tries + 1}`)
      busy = true
      run(`${request} try ${tries + 1}`).finally(() => {
        try {
          file.delete()
        } catch {}
        busy = false
      })
    } catch {}
  }, 2000)
}
