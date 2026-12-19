/* global __DEV__ */
// Dev builds only: a measured run of the phone's transcription, both paths, on a real recording.
// Put a 16-bit PCM WAV and a request in the app's documents (xcrun simctl get_app_container <udid>
// dev.ciranda.capy data → Documents/, or adb … run-as dev.ciranda.capy → files/):
//
//   capy-ai-test.wav     the speech
//   capy-ai-test.txt     what to run: "download" first downloads the model if it isn't here;
//                        "model=WHISPER_SMALL_Q8_0" picks a transcription model; "llm" (or
//                        "llm=QWEN3_1_7B_INST_Q4", with "download-llm") also writes the minutes of
//                        what was said and measures the app's footprint around it (a real phone:
//                        QVAC runs no LLM on a simulator)
//
// It runs once per request (the request file is deleted), logs each step and writes
// capy-ai-test-result.json next to them: the times of each step (Date.now(), to read against the
// app's memory sampled outside), the words, and how long Whisper and the resampling took.
//   1. the voice message path: transcribeSamples(all of it, its rate)
//   2. the call path: the WAV cut into the call's 20 ms pieces at 48 kHz, fed in real time to the
//      same transcriber a call uses, with a plain energy gate standing in for media's voice
//      detector (60 ms attack, 300 ms hangover, as the desktop's vad.js)
import { File, Paths } from 'expo-file-system'
import * as ai from './index'
import { createTranscriber, type Segment } from './transcriber'
import { Decimator } from './pcm'

const REQUEST = 'capy-ai-test.txt'
const WAV = 'capy-ai-test.wav'
const RESULT = 'capy-ai-test-result.json'
const FRAME = 960 // 20 ms at 48 kHz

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
    await ai.refresh()
    const phone = await ai.measure()
    mark('status', { asr: ai.picked('asr')?.id || null, phone })
    // "model=WHISPER_SMALL_Q8_0": that one (downloaded first with "download")
    const wanted = /model=([A-Z0-9_]+)/.exec(request)?.[1] || ai.picked('asr')?.id || ai.MODEL.id
    if (!ai.downloaded('asr').includes(wanted) && /download/.test(request)) {
      mark('download-start', { model: wanted })
      await ai.download('asr', wanted)
      mark('download-done', { model: wanted })
    }
    if (!ai.downloaded('asr').includes(wanted)) throw new Error('No model on this phone')
    ai.pick('asr', wanted)

    // 1. a voice message
    mark('voice-start')
    const started = Date.now()
    const text = await ai.transcribeSamples(wav.samples, wav.rate)
    mark('voice-done', { ms: Date.now() - started, text })

    // 2. a call: 48 kHz pieces in real time through the call's transcriber
    let samples = wav.samples
    if (wav.rate !== 48000) throw new Error('the call path needs a 48 kHz WAV')
    const segments: (Segment & { whisperMs: number; wallMs: number })[] = []
    let callStart = 0
    let decimateMs = 0
    const times: number[] = []
    const transcriber = createTranscriber({
      clock: () => Date.now() - callStart,
      transcribing: () => true,
      transcribe: async (pcm) => {
        const at = Date.now()
        const out = await ai.transcribe(pcm)
        times.push(out.ms, Date.now() - at)
        return out
      },
      onSegment: (segment) => {
        const [whisperMs, wallMs] = times.splice(0, 2)
        segments.push({ ...segment, whisperMs, wallMs })
        mark('segment', { ...segment, whisperMs, wallMs })
      }
    })
    // the decimator's own cost on this JS thread, measured apart on the same sound
    const probe = new Decimator()
    const probeAt = Date.now()
    for (let from = 0; from + FRAME <= samples.length; from += FRAME) {
      probe.push(samples.subarray(from, from + FRAME))
    }
    decimateMs = Date.now() - probeAt
    mark('call-start', { decimateMs, pieces: Math.floor(samples.length / FRAME) })
    callStart = Date.now()
    let speech = 0
    let quiet = 0
    let talking = false
    await new Promise<void>((resolve) => {
      let from = 0
      const timer = setInterval(() => {
        // as many pieces as the clock says are due, as a mic gives them
        const due = Math.floor((Date.now() - callStart) / 20)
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

    // 3. "llm": the minutes of what was said, with the LLM picked (or "llm=<ID>", downloaded first
    // with "download-llm"), its time and the app's footprint before, at the end and after it goes
    if (/\bllm\b|llm=/.test(request)) {
      const llm = /llm=([A-Z0-9_]+)/.exec(request)?.[1] || ai.picked('llm')?.id || null
      if (llm && !ai.downloaded('llm').includes(llm) && /download-llm/.test(request)) {
        mark('llm-download-start', { model: llm })
        await ai.download('llm', llm)
        mark('llm-download-done', { model: llm })
      }
      if (!llm || !ai.downloaded('llm').includes(llm)) throw new Error('No LLM on this phone')
      ai.pick('llm', llm)
      const before = await ai.measure()
      mark('minutes-start', {
        model: llm,
        footprint: before?.footprint,
        allowance: before?.allowance
      })
      const at = Date.now()
      const words = segments.length ? segments : [{ startMs: 0, endMs: 1000, text }]
      const { minutes } = await ai.writeMinutes(
        words.map((segment) => ({ name: 'Ana', startMs: segment.startMs, text: segment.text })),
        ['Ana']
      ).promise
      const end = await ai.measure()
      mark('minutes-done', {
        ms: Date.now() - at,
        footprint: end?.footprint,
        allowance: end?.allowance,
        summary: minutes?.summary
      })
      await ai.unload('llm')
      const after = await ai.measure()
      mark('llm-unloaded', { footprint: after?.footprint, allowance: after?.allowance })
    }
    await ai.stop()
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
      // The request stays until the run is over: a JS reload in the middle of one (another file
      // saved on the one Metro) starts it again, three times at most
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
