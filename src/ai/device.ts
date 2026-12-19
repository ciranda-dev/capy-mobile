/* global __DEV__ */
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
  footprint: number | null
  simulator: boolean
}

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

export async function aiHome(): Promise<string | null> {
  if (!native) return null
  try {
    const home = await native.aiHome()
    return typeof home === 'string' && home.startsWith('/') ? home.replace(/\/+$/, '') : null
  } catch {
    return null
  }
}

// iOS may reset the backup exclusion mark on some file operations
export function keepOutOfBackups(path: string) {
  if (!native || Platform.OS !== 'ios') return
  native.excludeFromBackup(path).catch(() => {})
}

export async function qvacSize(): Promise<number | null> {
  if (!native) return null
  try {
    const bytes = await native.qvacSize()
    return Number.isFinite(bytes) && bytes >= 0 ? bytes : null
  } catch {
    return null
  }
}

export async function qvacRemove(): Promise<boolean> {
  if (!native) return false
  try {
    return (await native.qvacRemove()) === true
  } catch {
    return false
  }
}

export async function qvacCacheRemove(): Promise<boolean> {
  if (!native?.qvacCacheRemove) return false
  try {
    return (await native.qvacCacheRemove()) === true
  } catch {
    return false
  }
}
