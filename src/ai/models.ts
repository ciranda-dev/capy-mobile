// The models a phone offers (capy-mobile 0.0.2 item 7; MOBILE-AI-MODELS-0.0.2.md) and the rule that
// says, per model, whether this phone can run it. Pure: no React Native, no imports, so the unit tests
// run it in Node (test/ai-models.test.ts). The words are the English keys of t(), translated where
// they are shown; every size is QVAC's registry expectedSize (@qvac/inference 0.22.0, bytes), and
// every measurement of the phone comes from its own native APIs (modules/capy-device).
//
// The rule, the desktop's "over half the memory" warning rebuilt for phones:
// - what the phone can give: on iOS the app's own allowance (os_proc_available_memory, read while
//   no call runs) less a reserve of min(1 GiB, 20 %), QVAC's own mobile reserve; on Android half the
//   phone's memory (the desktop's rule: the system and the other apps keep the rest), and no LLM at
//   all on a low-RAM phone or one under 4 GB (QVAC: "Below 4 GB, most LLMs may fail to load");
// - what a model takes: its weights and its context's cache at the phone's 4,096 tokens, from
//   QVAC's own catalog (a floor, research table 2.2), or the whisper.cpp README's figure. A floor
//   can only rule a model out: one that fits it "fits", and only a model that ran on this phone
//   "runs well" (Capy keeps that it did, and that Capy closed while one loaded);
// - the disk: a download needs about twice the model's size while it comes (QVAC's registry client
//   streams it out of its store into the file) and room to spare.

export type Kind = 'asr' | 'llm' | 'embed'

export type Model = {
  id: string // QVAC's registry constant
  kind: Kind
  name: string // the model's own name, as Capy shows it
  label: string // what it is for, a t() key
  note: string // a t() key
  tongues: string // the languages it knows, a t() key
  size: number // bytes it downloads (a Whisper also brings the voice activity model: VAD_SIZE)
  // bytes it takes in memory at the phone's context: { ios: Metal's q8 cache, android: f16 }
  floor: { ios: number; android: number }
  license: string
  terms?: 'llama' | 'gemma' // a license accepted before it downloads (the desktop's model-terms.js)
  noArabic?: boolean // it doesn't know Arabic (Llama 3.2's eight languages)
  default?: boolean // what the kind uses when it is here and nothing was picked
}

const MB = 1e6
const GB = 1e9

// The Silero voice activity model every Whisper downloads and loads with (capy-worker lib/asr.js)
export const VAD_SIZE = 885098
// The phone's LLM context (capy-worker lib/phone.js CTX)
export const CTX = 4096
// The context the LLM loads with once 4,096 tokens couldn't get their memory on this phone (0.0.4
// item 18): the least the worker runs one with (lib/phone.js MIN_CTX). The prompts are cut to fit
// it (the worker's fit.js), so a long call is written in more parts
export const SMALL_CTX = 2048
// A download is offered when the disk has twice the model and this to spare
export const DISK_SPARE = 500 * MB
// What no phone under it can hold an LLM with (QVAC "System requirements")
export const LLM_MIN_TOTAL = 4 * GB

export const MODELS: Record<Kind, Model[]> = {
  asr: [
    {
      id: 'WHISPER_TINY_Q8_0',
      kind: 'asr',
      name: 'Whisper Tiny',
      label: 'Lightest',
      note: 'Quickest, for a phone short on memory',
      tongues: 'About 100 languages',
      size: 43537433,
      // whisper.cpp's README: tiny "~273 MB" (its f16 file; this q8_0 one takes less)
      floor: { ios: 273 * MB, android: 273 * MB },
      license: 'MIT License'
    },
    {
      id: 'WHISPER_BASE_Q8_0',
      kind: 'asr',
      name: 'Whisper Base',
      label: 'Standard',
      note: 'Fast, and good for most calls',
      tongues: 'About 100 languages',
      size: 81768585,
      floor: { ios: 388 * MB, android: 388 * MB }, // "~388 MB"
      license: 'MIT License',
      default: true
    },
    {
      id: 'WHISPER_SMALL_Q8_0',
      kind: 'asr',
      name: 'Whisper Small',
      label: 'Accurate',
      note: 'Fewer mistakes, a little slower',
      tongues: 'About 100 languages',
      size: 264464607,
      floor: { ios: 852 * MB, android: 852 * MB }, // "~852 MB"
      license: 'MIT License'
    }
  ],
  llm: [
    {
      id: 'LLAMA_3_2_1B_INST_Q4_0',
      kind: 'llm',
      name: 'Llama 3.2 1B',
      label: 'Lightest',
      note: 'Faster, lighter notes, for a phone short on memory',
      tongues: 'Eight languages, English, Portuguese and Spanish among them; not Arabic',
      size: 773025824,
      floor: { ios: 0.84 * GB, android: 0.91 * GB },
      license: 'Llama 3.2 Community License',
      terms: 'llama',
      noArabic: true
    },
    {
      id: 'QWEN3_1_7B_INST_Q4',
      kind: 'llm',
      name: 'Qwen3 1.7B',
      label: 'Fast',
      note: 'Quicker minutes than the larger models',
      tongues: '119 languages',
      size: 1056782912,
      floor: { ios: 1.31 * GB, android: 1.53 * GB },
      license: 'Apache License 2.0',
      default: true
    },
    {
      id: 'QWEN3_4B_INST_Q4_K_M',
      kind: 'llm',
      name: 'Qwen3 4B',
      label: 'Better',
      note: 'Sharper minutes: owners and dates right more often',
      tongues: '119 languages',
      size: 2497280256,
      floor: { ios: 2.82 * GB, android: 3.1 * GB },
      license: 'Apache License 2.0'
    }
  ],
  embed: [
    {
      id: 'EMBEDDINGGEMMA_300M_Q4_0',
      kind: 'embed',
      name: 'EmbeddingGemma 300M',
      label: 'Search & ask',
      note: 'Finds the moments of the calls a question is about',
      tongues: 'More than 100 languages',
      size: 277852192,
      floor: { ios: 0.28 * GB, android: 0.28 * GB },
      license: 'Gemma Terms of Use',
      terms: 'gemma',
      default: true
    }
  ]
}

export const KINDS: Kind[] = ['asr', 'llm', 'embed']

// The setting each kind is picked with (the desktop's keys; EmbeddingGemma has no choice)
export const KEYS: Record<Kind, string> = { asr: 'asrModel', llm: 'llmModel', embed: 'embedModel' }

export function modelById(id: string | null | undefined): Model | null {
  if (!id) return null
  for (const kind of KINDS) {
    const found = MODELS[kind].find((model) => model.id === id)
    if (found) return found
  }
  return null
}

// What a model downloads, in bytes: a Whisper brings the voice activity model
export function sizeOf(model: Model | null | undefined) {
  if (!model) return 0
  return model.size + (model.id.startsWith('WHISPER_') ? VAD_SIZE : 0)
}

// The model a kind uses: the one picked when it is here, else the default when it is here, else
// the first one here; null while none is (nothing is picked until something is downloaded)
export function pickedOf(kind: Kind, here: string[], stored: unknown): Model | null {
  const list = MODELS[kind]
  const has = (model: Model) => here.includes(model.id)
  return (
    list.find((model) => model.id === stored && has(model)) ||
    list.find((model) => model.default && has(model)) ||
    list.find(has) ||
    null
  )
}

// ---- This phone

// What modules/capy-device reads, as plain numbers (bytes); null where it can't tell
export type Device = {
  platform: 'ios' | 'android'
  total: number | null // the phone's memory
  allowance: number | null // iOS: what this app may still take now (0 or null: no figure)
  available: number | null // Android: what the system has free now
  threshold: number | null // Android: where the low-memory killer starts
  lowRam: boolean // Android: the phone calls itself a low-RAM device
  free: number | null // free space on the disk
}

// What this phone can give a model, in bytes, or null when nothing says it. What it can really load,
// never its whole memory (0.0.4 item 18): iOS ends an app on its own footprint against a limit of
// its own, so the app's allowance; Android's low-memory killer acts on the whole system, so what is
// free now above where it starts killing apps, never more than half the memory (QVAC's model-fit
// takes the same bases: the process on iOS, the system with the mobile reserve on Android)
export function budgetOf(device: Device | null, kind: Kind): number | null {
  if (!device) return null
  if (device.platform === 'ios') {
    const allowance = positive(device.allowance)
    if (allowance === null) return null
    return allowance - reserveOf(allowance)
  }
  const total = positive(device.total)
  if (total === null) return null
  if (kind !== 'asr' && (device.lowRam || total < LLM_MIN_TOTAL)) return 0
  const available = positive(device.available)
  if (available === null) return total / 2
  const room = available - (positive(device.threshold) ?? 0)
  return Math.max(0, Math.min(total / 2, room - reserveOf(room)))
}

// QVAC's mobile reserve: min(1 GiB, 20 %) of what there is
function reserveOf(bytes: number) {
  return Math.min(1024 * 1024 * 1024, Math.max(0, bytes) * 0.2)
}

export type Verdict =
  | 'runs' // it ran on this phone
  | 'fits' // its floor fits what this phone can give
  | 'heavy' // more than this phone can give
  | 'closed' // Capy closed while it loaded here (iOS ends an app that takes too much)
  | 'bigger' // at least as heavy as one of its kind that closed Capy here (0.0.4 item 18)
  | 'unknown' // nothing says what this phone can give

// What this phone saw of a model, kept in its settings: it ran, Capy closed while it loaded or ran,
// and the context it loads with (SMALL_CTX once 4,096 tokens didn't fit)
export type History = { ran?: boolean; closed?: boolean; ctx?: number }

function needOf(model: Model, device: Device | null) {
  return device?.platform === 'ios' ? model.floor.ios : model.floor.android
}

// history: what this phone saw of the model; all: of every model (a bigger one than a model that
// closed Capy here would close it too: never "should run", never recommended)
export function verdictOf(
  model: Model,
  device: Device | null,
  history: History = {},
  all: Record<string, History> = {}
): Verdict {
  if (history.closed) return 'closed'
  if (!history.ran && closedBelow(model, device, all)) return 'bigger'
  const budget = budgetOf(device, model.kind)
  if (budget === null) return 'unknown'
  if (needOf(model, device) > budget) return 'heavy'
  return history.ran ? 'runs' : 'fits'
}

// A model of the same kind that closed Capy on this phone and needs no more memory than this one,
// or null
export function closedBelow(
  model: Model,
  device: Device | null,
  all: Record<string, History> = {}
): Model | null {
  const need = needOf(model, device)
  return (
    MODELS[model.kind].find(
      (other) => other.id !== model.id && all[other.id]?.closed && needOf(other, device) <= need
    ) || null
  )
}

// Whether a verdict lets the phone run the model by itself (after a call): only one that may fit
export function mayRun(verdict: Verdict) {
  return verdict === 'runs' || verdict === 'fits' || verdict === 'unknown'
}

// The context the LLM loads with on this phone: 4,096 tokens, or SMALL_CTX once those didn't fit
export function ctxOf(history: History | null | undefined) {
  return history?.ctx === SMALL_CTX ? SMALL_CTX : CTX
}

// The disk: whether a download can start, and what it needs (bytes)
export function diskOf(model: Model, device: Device | null) {
  const needs = 2 * sizeOf(model) + DISK_SPARE
  const free = positive(device?.free ?? null)
  return { needs, free, ok: free === null || free >= needs }
}

// The card marked "Recommended for this phone" of a kind: the default when it fits, else the
// lightest that does; null when none does (or nothing says)
export function recommendedOf(
  kind: Kind,
  device: Device | null,
  history: Record<string, History> = {}
): Model | null {
  const good = (model: Model) =>
    ['runs', 'fits'].includes(verdictOf(model, device, history[model.id], history))
  const list = MODELS[kind]
  return list.find((model) => model.default && good(model)) || list.find(good) || null
}

// Android, at the moment a model loads: whether the system has room for it now, above the line
// where it starts killing apps (else "Not enough free memory right now", no verdict on the phone)
export function roomNow(model: Model, device: Device | null) {
  if (!device || device.platform !== 'android') return true
  const available = positive(device.available)
  if (available === null) return true
  const reserve = Math.min(1024 * 1024 * 1024, available * 0.2)
  return model.floor.android + reserve <= available - (positive(device.threshold) ?? 0)
}

function positive(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

// ---- When the LLM may run on this phone (research 4.4): never in a call (the caller knows), and
// not on a phone saving its battery, low and unplugged, or hot. "Write the notes now" overrides it

export type Power = {
  lowPower: boolean
  thermal: 'nominal' | 'fair' | 'serious' | 'critical'
  battery: number // 0-1, or -1 when the phone doesn't say
  charging: boolean
}

export const LOW_BATTERY = 0.2

// null: it may run; else why not, a t() key
export function holdOf(power: Power | null): string | null {
  if (!power) return null
  if (power.thermal === 'serious' || power.thermal === 'critical') {
    return 'This phone is warm: the notes wait until it cools down'
  }
  if (power.lowPower) return 'The phone is saving its battery: the notes wait until it stops'
  if (!power.charging && power.battery >= 0 && power.battery < LOW_BATTERY) {
    return 'The battery is low: the notes wait for a charger'
  }
  return null
}
