/* global __DEV__ */
// What this phone can give the on-device AI, read from its own APIs (modules/capy-device: iOS's
// os_proc_available_memory and footprint, Android's ActivityManager.MemoryInfo, the power and heat
// state) and the disk's free space (expo-file-system's Paths.availableDiskSpace). Read on the phone
// and kept nowhere but in memory: nothing of it goes to a worker or a peer. Null where a build has
// no module (an update of the JavaScript reaching an older app): then nothing says what the phone
// can give, and every model reads "Capy can't read this phone's memory".
import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo-modules-core'
import { Paths } from 'expo-file-system'
import * as settings from '../store/settings'
import type { Device, Power } from './models'

type NativeMemory = {
  platform: 'ios' | 'android'
  total: number
  allowance?: number
  footprint?: number
  simulator?: boolean
  available?: number
  threshold?: number
  lowMemory?: boolean
  lowRam?: boolean
}

type NativeDevice = {
  memory(): Promise<NativeMemory>
  power(): Promise<Power>
  aiHome(): Promise<string | null>
  excludeFromBackup(path: string): Promise<boolean>
  qvacSize(): Promise<number>
  qvacRemove(): Promise<boolean>
  qvacCacheRemove(): Promise<boolean>
}

const native = requireOptionalNativeModule<NativeDevice>('CapyDevice')

export function here() {
  return native !== null
}

const number = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

export type Reading = Device & {
  footprint: number | null // the app's own, now (iOS phys_footprint, Android PSS)
  simulator: boolean
}

// The phone now. A dev build can stand in for a smaller phone (capy://dev/set?aiAllowance=<bytes>),
// so the verdicts can be seen on a simulator, whose allowance iOS doesn't set
export async function read(): Promise<Reading | null> {
  if (!native) return null
  let memory: NativeMemory
  try {
    memory = await native.memory()
  } catch {
    return null
  }
  let free: number | null = null
  try {
    free = number(Paths.availableDiskSpace)
  } catch {}
  const reading: Reading = {
    platform: memory.platform === 'android' ? 'android' : 'ios',
    total: number(memory.total),
    allowance: number(memory.allowance),
    available: number(memory.available),
    threshold: number(memory.threshold),
    lowRam: memory.lowRam === true,
    free,
    footprint: number(memory.footprint),
    simulator: memory.simulator === true
  }
  if (__DEV__) {
    const stand = number(settings.get('aiAllowance'))
    if (stand !== null && stand > 0) {
      if (reading.platform === 'ios') reading.allowance = stand
      else reading.total = stand * 2
    }
    const disk = number(settings.get('aiFree'))
    if (disk !== null && disk > 0) reading.free = disk
  }
  return reading
}

export async function power(): Promise<Power | null> {
  if (!native) return null
  try {
    const value = await native.power()
    return {
      lowPower: value.lowPower === true,
      thermal: ['fair', 'serious', 'critical'].includes(value.thermal) ? value.thermal : 'nominal',
      battery: number(value.battery) ?? -1,
      charging: value.charging === true
    }
  } catch {
    return null
  }
}

// QVAC's home: a directory out of the backups (iOS: the documents, its .qvac marked; Android: the
// no-backup files, the old files/.qvac moved there once). Null without the module
export async function aiHome(): Promise<string | null> {
  if (!native) return null
  try {
    const home = await native.aiHome()
    return typeof home === 'string' && home.startsWith('/') ? home.replace(/\/+$/, '') : null
  } catch {
    return null
  }
}

// After a download: the mark set again (iOS may reset it on some file operations)
export function keepOutOfBackups(path: string) {
  if (!native || Platform.OS !== 'ios') return
  native.excludeFromBackup(path).catch(() => {})
}

// The bytes QVAC's folder takes on this phone (its models, its registry store), null when unknown
export async function qvacSize(): Promise<number | null> {
  if (!native) return null
  try {
    const bytes = await native.qvacSize()
    return Number.isFinite(bytes) && bytes >= 0 ? bytes : null
  } catch {
    return null
  }
}

// QVAC's whole folder off the phone (the worklet must have let go of it first): true when it's gone
export async function qvacRemove(): Promise<boolean> {
  if (!native) return false
  try {
    return (await native.qvacRemove()) === true
  } catch {
    return false
  }
}

// QVAC's registry store off the phone, with the worklet stopped: a download's bytes stay in it after
// QVAC's client lets them go (its RocksDB log and blob files), about a model's size each time; the
// models don't need it, and QVAC makes it again for the next download
export async function qvacCacheRemove(): Promise<boolean> {
  if (!native?.qvacCacheRemove) return false
  try {
    return (await native.qvacCacheRemove()) === true
  } catch {
    return false
  }
}
