// This phone's own settings, as the desktop's renderer/js/settings.js keeps them in localStorage:
// the theme, the language, which rooms are pinned or muted here, where each room was read to.
// They never leave the phone (nothing here goes to the worker unless a screen sends it). A JSON
// file in the app's documents, read once at start and written a moment after a change (the
// changes of that moment in one write; at once for a change a reload follows, and before Capy
// leaves the screen): each message read in an open chat wrote the whole file on the JavaScript
// thread as it came (0.0.3 item 12).
import { AppState } from 'react-native'
import { File, Paths } from 'expo-file-system'

const DEFAULTS: Record<string, any> = {
  theme: 'system', // 'system' | 'dark' | 'light'
  accent: 0, // 0-4: Lavender, Mint, Amber, Sky, Rose
  language: 'en',
  languageAuto: false,
  lastRead: {}, // room id -> id of the newest message read here
  threadRead: {},
  pinnedRooms: [],
  mutedRooms: []
}

let file: File | null = null
let values: Record<string, any> = { ...DEFAULTS }
const listeners = new Set<() => void>()
const WRITE_AFTER = 400 // ms
let writing: ReturnType<typeof setTimeout> | null = null

function load() {
  try {
    file = new File(Paths.document, 'capy-settings.json')
    if (file.exists) values = { ...DEFAULTS, ...JSON.parse(file.textSync()) }
  } catch (err) {
    console.warn('settings:', err)
  }
}
load()

export function get(key: string) {
  return values[key]
}

// The file as the settings are now, if a write waits
export function flush() {
  if (!writing) return
  clearTimeout(writing)
  writing = null
  try {
    file?.write(JSON.stringify(values))
  } catch (err) {
    console.warn('settings:', err)
  }
}
AppState.addEventListener('change', (state) => {
  if (state !== 'active') flush()
})

// quiet: kept, and nobody told (a change the app applies with a reload, the language's direction):
// written at once, for the reload to find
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
