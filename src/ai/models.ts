export type Kind = 'asr' | 'llm' | 'embed' | 'ocr'

export type Model = {
  id: string
  kind: Kind
  name: string
  label: string
  note: string
  tongues: string
  size: number
  floor: { ios: number; android: number }
  license: string
  terms?: 'llama' | 'gemma'
  noArabic?: boolean
  default?: boolean
}

const MB = 1e6
const GB = 1e9

export const VAD_SIZE = 885098
export const CTX = 4096
export const SMALL_CTX = 2048
export const DISK_SPARE = 500 * MB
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
      floor: { ios: 388 * MB, android: 388 * MB },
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
      floor: { ios: 852 * MB, android: 852 * MB },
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
  ],
  ocr: [
    {
      id: 'OCR_DOCTR_RECOGNIZER',
      kind: 'ocr',
      name: 'docTR',
      label: 'Standard',
      note: 'Reads the words on pictures in your rooms, so search finds them',
      tongues: 'Latin letters',
      size: 12550784,
      floor: { ios: 0.15 * GB, android: 0.15 * GB },
      license: 'Apache License 2.0',
      default: true
    }
  ]
}

export const KINDS: Kind[] = ['asr', 'llm', 'embed', 'ocr']

export const KEYS: Record<Kind, string> = {
  asr: 'asrModel',
  llm: 'llmModel',
  embed: 'embedModel',
  ocr: 'ocrModel'
}

export function modelById(id: string | null | undefined): Model | null {
  if (!id) return null
  for (const kind of KINDS) {
    const found = MODELS[kind].find((model) => model.id === id)
    if (found) return found
  }
  return null
}

export function sizeOf(model: Model | null | undefined) {
  if (!model) return 0
  return model.size + (model.id.startsWith('WHISPER_') ? VAD_SIZE : 0)
}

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

export type Device = {
  platform: 'ios' | 'android'
  total: number | null
  allowance: number | null
  available: number | null
  threshold: number | null
  lowRam: boolean
  free: number | null
}

// iOS kills an app on its own footprint limit, Android's low-memory killer acts on the whole system
export function budgetOf(device: Device | null, kind: Kind): number | null {
  if (!device) return null
  if (device.platform === 'ios') {
    const allowance = positive(device.allowance)
    if (allowance === null) return null
    return allowance - reserveOf(allowance)
  }
  const total = positive(device.total)
  if (total === null) return null
  if ((kind === 'llm' || kind === 'embed') && (device.lowRam || total < LLM_MIN_TOTAL)) return 0
  const available = positive(device.available)
  if (available === null) return total / 2
  const room = available - (positive(device.threshold) ?? 0)
  return Math.max(0, Math.min(total / 2, room - reserveOf(room)))
}

function reserveOf(bytes: number) {
  return Math.min(1024 * 1024 * 1024, Math.max(0, bytes) * 0.2)
}

export type Verdict = 'runs' | 'fits' | 'heavy' | 'closed' | 'bigger' | 'unknown'

export type History = { ran?: boolean; closed?: boolean; ctx?: number }

function needOf(model: Model, device: Device | null) {
  return device?.platform === 'ios' ? model.floor.ios : model.floor.android
}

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

export function mayRun(verdict: Verdict) {
  return verdict === 'runs' || verdict === 'fits' || verdict === 'unknown'
}

export function ctxOf(history: History | null | undefined) {
  return history?.ctx === SMALL_CTX ? SMALL_CTX : CTX
}

export function diskOf(model: Model, device: Device | null) {
  const needs = 2 * sizeOf(model) + DISK_SPARE
  const free = positive(device?.free ?? null)
  return { needs, free, ok: free === null || free >= needs }
}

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

export type Power = {
  lowPower: boolean
  thermal: 'nominal' | 'fair' | 'serious' | 'critical'
  battery: number
  charging: boolean
}

export const LOW_BATTERY = 0.2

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
