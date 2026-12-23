# src/ai: the on-device AI on the phone

The phone's side of Capy's AI: the phone does
what the desktop does, with models a phone can hold, and only outside calls for the LLM. Everything
runs on the phone with QVAC; nothing is sent anywhere, nothing downloads without a tap, and no fit
lookup reaches QVAC's registry for a model that isn't here, except Edit with AI's when it is tapped
(`assessModelFit` runs only then).

| Kind  | Models (QVAC registry constants)                                                         | For                                                                          |
| ----- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| asr   | Whisper Tiny, **Base** (default), Small (`WHISPER_*_Q8_0`), with Silero's VAD            | your voice in a call, a voice message on request                             |
| llm   | Llama 3.2 1B (`…_Q4_0`), **Qwen3 1.7B** (default, `QWEN3_1_7B_INST_Q4`), Qwen3 4B        | after a call: your minutes, decisions/tasks/questions, chapters              |
| embed | EmbeddingGemma 300M (`EMBEDDINGGEMMA_300M_Q4_0`)                                         | Search & ask (with the LLM), outside calls                                   |
| nmt   | Bergamot, one model per way (`BERGAMOT_EN_PT`, `BERGAMOT_ES_EN`…), each downloaded alone | caption translation, in calls too, and a message's Translate (never the LLM) |

Not on a phone: Parakeet, Whisper large-v3 Turbo, Qwen3 8B, and every LLM job while a call is on
(Catch me up, "so far", live suggestions, the agenda's follow, the check-in draft, the call's Ask):
the worklet refuses them while `setInCall(true)` holds and lets the models go; a computer in the room
does those. The LLM's context is 4,096 tokens (the worker's `lib/phone.js` caps it).

## How it runs

- **The desktop's own AI worker**: capy-worker's `workers/qvac.js` (with its `workers/lib/asr.js`
  and the libs it requires; this repo's `workers/qvac.js` is `require('capy-worker/qvac')`),
  bundled with `bare-pack` into `src/ai/qvac.bundle.js` and run as a **second react-native-bare-kit worklet** beside the room worker
  (Bare Kit docs: `new Worklet(id)`, `start(filename, source, args)`, one IPC duplex each). Its
  pipe is the desktop's: one JSON object per frame, `t` the tag (`config`, `load`, `cancel-load`,
  `status`, `delete`, `transcribe` → `progress`, `waiting`, `loaded`, `status`, `transcript`,
  `error`). Behind `isBareKit` it registers only QVAC's whisper plugin, keeps Whisper Base whatever
  model is named, refuses everything but transcription, and never exits itself: `pear:shutdown`
  lets the model go (QVAC's `close()`) and answers `{ t: 'closed' }`, then this side terminates
  the worklet (QVAC's SDK does the same before it terminates its own: a worklet torn down while an
  addon holds handles into it crashes the app).
- **Started as QVAC's Expo client starts its worklet** (`@qvac/sdk`'s `expo-rpc-client.js`): argv
  `['react-native-bare-kit', 'worker.js', JSON.stringify({ HOME_DIR: <documents dir> })]`, so
  QVAC keeps its model, its registry store and its lock under `<documents>/.qvac/`. Deviation,
  named: Capy runs `@qvac/inference` (QVAC's Bare engine, the one its docs name for Bare in
  production) in its own worklet with the desktop's file, not `@qvac/sdk`'s RPC client, so the
  phone and the computer run the same code.
- **The model** is QVAC's `WHISPER_BASE_Q8_0` (82 MB, downloaded once from QVAC's registry over
  its P2P network, never by itself: only `download()` starts it), on the CPU as on the desktop.
- **Audio**: the call's own 20 ms pieces of your mic (48 kHz, before any filter, as the desktop's
  `media/voice.js` `onSamples`), cut into utterances by your own voice detector exactly as the
  desktop's `media/transcriber.js` does (pre-roll, 700 ms joins, 25 s cuts, 300 ms minimum), and
  one with under 250 ms of talking or whose loudest tenth of a second is under -48 dBFS is no words
  (`speech.ts`: Whisper makes words up for a breath or a far sound),
  resampled to Whisper's 16 kHz s16le here (a windowed-sinc low-pass, then every third sample;
  the desktop has the browser's OfflineAudioContext for it). Each person transcribes only their
  own voice: the transcript is labelled by speaker without guessing.
- **Memory**: the model loads when a call with "Transcribe my voice" on starts (or a voice message
  is transcribed) and the worklet is let go of a minute after the last use, so nothing stays
  resident between calls.

## API: the transcription model

```ts
// The one model (Settings → Notes & AI)
ai.MODEL                                   // { id: 'WHISPER_BASE_Q8_0', name: 'Whisper Base', size: 82e6 }
ai.useModel(): ModelState                  // React: { state, loading, available, percentage, downloaded,
                                           //   total, waiting, error, memory }
                                           // state: 'unknown' | 'none' | 'downloading' | 'here' | 'loaded'
                                           // loading: here and going into memory; available: false
                                           //   while this build has no AI bundle (state 'none')
ai.refresh(): Promise<ModelState>          // asks the worklet what is on disk
ai.download(): Promise<void>               // downloads (progress in useModel), then loads; rejects
                                           // with err.cancelled after cancelDownload()
ai.cancelDownload(): void
ai.remove(): Promise<void>                 // deletes the model from the phone

// "Transcribe my voice": opt-in, off by default (settings key 'transcribe', the desktop's key;
// the desktop defaults it on, a phone off). Whisper's language is 'speechLanguage' (Settings →
// Notes & AI, "The language I speak"), else the app's (pt-BR → pt); 'auto' only when picked
// These four are state.ts's
state.language(): string                   // 'pt', 'en'…, or 'auto'
state.transcribing(): boolean
state.setTranscribing(on: boolean): void
state.useTranscribing(): boolean
```

## What runs where

- **The desktop's own AI worker**, capy-worker's `workers/qvac.js` (`require('capy-worker/qvac')`),
  bundled with `bare-pack` into `src/ai/qvac.bundle.js` and run as a second react-native-bare-kit
  worklet (client.ts). Behind `isBareKit` it registers Whisper, llama.cpp (completion and embeddings)
  and nmtcpp, never Parakeet, keeps only the phone's models (`lib/phone.js`), and refuses what a phone
  doesn't do with `'A phone doesn’t do this: a computer in the room does'`. Its pipe is the desktop's
  (one JSON object per frame, `t` the tag), plus the phone's `in-call`, `nmt-status`, `nmt-load`,
  `nmt-delete` and `delete { kind, model }` (the header of capy-worker's `workers/qvac.js`).
- **Read aloud** (readAloud.ts, voices.ts): Supertone's Supertonic 3 (`TTS_MULTILINGUAL_SUPERTONIC3_Q8_0`,
  127 MB, 31 languages) through `speech-status`, `speech-load`, `speech-delete` and `speak`, which answers
  `speech { id, rate, pcm }` per piece and `spoken`; an error with no id names its `request`. Each piece becomes a WAV in the cache, played by
  `CapyMedia`'s file player at the chosen speed. Offered under the transcription model's budget
  (`voiceFits`, a 300 MB floor), never in a secure room.
- **QVAC's home** (`HOME_DIR`, argv as @qvac/sdk's Expo client starts its worklet) is out of the
  backups (device.ts, `modules/capy-device`): iOS keeps the documents directory and marks `.qvac`
  `isExcludedFromBackup` (again after each download); Android uses the no-backup files directory and
  moves an earlier `files/.qvac` there once.
- **A cancelled or failed download leaves nothing**: the worker cancels with QVAC's `clearCache` and
  removes what came under its size.
- **What the phone can give** (device.ts → `modules/capy-device`, Swift and Kotlin, read locally):
  iOS `os_proc_available_memory()` (the app's allowance; libuv's "available memory" is the system's
  free pages, not that), `phys_footprint`, `physicalMemory`, `thermalState`, Low Power Mode, the
  battery; Android `ActivityManager.MemoryInfo` and `isLowRamDevice()`, `getCurrentThermalStatus()`,
  Battery Saver, the battery; the disk's free space from `Paths.availableDiskSpace`.
- **The verdict per model** (models.ts, pure, `test/ai-models.test.ts`): the budget is what the phone
  can really load, never its whole memory: iOS's allowance for this app less
  min(1 GiB, 20 %) (QVAC's mobile reserve); Android's memory free now above the low-memory killer's
  line, less the same reserve, at most half the memory (none for an LLM on a low-RAM phone or one under
  4 GB); a model's need is its floor at 4,096 tokens from QVAC's catalog. Over the
  budget: "Needs more memory than this phone has"; under it: "Should run on this phone…", and "Runs
  well on this phone" once it ran here; "Capy closed while it loaded on this phone" when Capy was
  closed during a load or a job (`aiLoading` stays set; the error log keeps it for a bug report), and
  "Heavier than a model that closed Capy on this phone" for one of its kind at least as heavy (never
  recommended). A download is offered when the disk has 2 × its size + 500 MB. No figure: "Capy
  can’t read this phone’s memory". QVAC's own `assessModelFit` (@qvac/inference 0.22) is not asked:
  it runs only in the AI worker (a message capy-worker's `qvac.js` doesn't have yet) and fetches each
  model's description from QVAC's registry.
- **Memory errors** (errors.ts): what the engine says when a model can't get its memory ("Failed to
  load model: Failed to initialize context", a buffer it couldn't allocate) reaches a person as a
  sentence, never the engine's words, and the job's error says `noRoom`.
- **After a call** (after-call.ts, after-plan.ts, found.ts; the desktop's after-call.js,
  after-plan.js and found.js): one call at a time, minutes → decisions and tasks → open questions →
  chapters, only while Capy is on screen (leaving it stops the job, which goes on when Capy is back),
  not in a call, not in a secure room, and not while the phone is warm (`serious`), saving its
  battery, or under 20 % unplugged; "Write the notes now" goes past those three. One
  model at a time (Whisper and EmbeddingGemma let go of before the LLM loads, the LLM after each
  step); a step whose memory ran out is tried once with a 2,048-token context (kept for that model),
  then the steps left say why they didn't run; nothing runs by itself with a model that closed Capy
  here, one heavier than it or one over the budget, nor when the room has minutes already (another
  device's: "Write the notes now" offers it); a run Capy closed in (`afterCallRunning` still set at the
  next start) isn't started again by itself, and its notes say so with Try again. A phone that never
  downloaded a notes model never starts the AI's engine for this. Each device keeps
  its own minutes (the worker's `app-storage/minutes`), shown first in the notes; the first written is
  shared with the room only when it has none (`set-minutes`). Suggestions stay on the phone until a
  tap adds them (`add-found-decision`, `add-found-task`).
- **Memory**: a model loads when a job needs it; the worklet goes a minute after the last use; the LLM
  is unloaded after each after-call step, when Capy leaves the screen and on iOS's memory warning.

## API

```ts
// models.ts
MODELS, KEYS, verdictOf(model, reading, history), diskOf(model, reading), recommendedOf(kind, reading, history)
// index.ts: what the screens read, and Settings' downloads
useAi(): AiState                                    // React: { available, known, kinds: { asr, llm, embed:
                                                    //   { model, loaded, downloaded[], coming, percentage, bytes,
                                                    //   waiting, error, failed } }, nmt, history }
useModel(): ModelState                              // the one-model shape, of the transcription model in use
download(kind, id), cancelDownload(kind), remove(kind, id), removeAll(), used()
nmtStatus(models), nmtDownload(model), cancelNmt(), nmtRemove(model), translate(text, { from, to })
translateMessage(text, { to, from, secure, mentions }) // { promise, cancel }; an AiError's code and models say why not
// state.ts
snapshot(), measure(): Promise<Reading>, lastReading() // the phone now (device.ts)
picked(kind), hasModel(kind), downloaded(kind), mayHave(kind), verdictNow(kind)
transcribing(), setTranscribing(on), useTranscribing(), language()
// worklet.ts
refresh(), ready(kind), pick(kind, id), smallerContext(), unload(kind)
setInCall(on)                                       // after-call.ts follows the call area's session
stop()                                              // lets the models go and terminates the worklet
// jobs.ts
writeMinutes(…), myMinutes(space, callId), detect(kind, payload), chapters(space, callId, transcript, { mode })
index(space, docs), askMeetings(space, question, { onDelta, today }), prepareSummary(facts),
writeMissed(facts), draftFollowUp(facts)
// voice.ts
prepare(), startCallTranscript({ roomId, callId, clock, call, onSegment }), transcribeSamples(samples, rate)
```

Kept in this phone's settings (`src/store/settings.ts`): `asrModel`, `llmModel`, `speechLanguage`,
`captionLanguage`, `autoMinutes`, `suggestFindings`, `suggestQuestions`, `modelTerms` (Llama's and
Gemma's licenses accepted here), `aiHistory` ({ id: { ran, closed } }), `aiFound`, `afterCalls` and `missedRecaps`
(per identity; Log out and erase removes them). Dev builds only: `capy://dev/set?aiAllowance=<bytes>`
and `aiFree=<bytes>` stand in for a smaller phone; `devtest.ts` measures the transcription paths and,
with `llm`, the minutes and the footprint around them (a real phone: QVAC runs no LLM on a simulator).
