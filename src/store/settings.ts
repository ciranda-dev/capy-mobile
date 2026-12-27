import { AppState } from 'react-native'
import { File, Paths } from 'expo-file-system'

const DEFAULTS: Record<string, any> = {
  theme: 'system',
  accent: 0,
  language: 'en',
  languageAuto: false,
  lastRead: {},
  threadRead: {},
  pinnedRooms: [],
  mutedRooms: []
}

let file: File | null = null
let values: Record<string, any> = { ...DEFAULTS }
const listeners = new Set<() => void>()
const WRITE_AFTER = 400
let writing: ReturnType<typeof setTimeout> | null = null

function load() {
  try {
    file = new File(Paths.document, 'capy-settings.json')
    // a new install speaks the phone's language until one is picked
    values = file.exists
      ? { ...DEFAULTS, ...JSON.parse(file.textSync()) }
      : { ...DEFAULTS, languageAuto: true }
  } catch (err) {
    console.warn('settings:', err)
  }
}
load()

export function get(key: string) {
  return values[key]
}

export function flush() {
  if (!writing) return
  clearTimeout(writing)
  writing = null
  try {
    file?.writeSync(JSON.stringify(values))
  } catch (err) {
    console.warn('settings:', err)
  }
}
AppState.addEventListener('change', (state) => {
  if (state !== 'active') flush()
})

export function set(key: string, value: any, { quiet = false }: { quiet?: boolean } = {}) {
  values = { ...values, [key]: value }
  if (!writing) writing = setTimeout(flush, WRITE_AFTER)
  if (quiet) flush()
  if (!quiet) for (const fn of listeners) fn()
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function snapshot() {
  return values
}
