import type { ComponentType, ReactNode } from 'react'
import type { ScreenDef } from '../navigation/types'
import type { Room } from '../store/rooms'
import { host } from './host'
import { capture } from '../screens/settings/errors'

export type RoomSection = { key: string; header: ReactNode; rooms: Room[] }

export type Extension = {
  screens: ScreenDef[]
  useRoomSections?: (rooms: Room[]) => RoomSection[] | null
  useRoomTag?: (roomId: string) => string | null
  usePersonOrg?: (roomId: string, key: string) => string | null
  RoomMark?: ComponentType<{ roomId: string; size: number }>
  RoomFacts?: ComponentType<{ roomId: string }>
  SettingsGroup?: ComponentType
  NewRoomGroup?: ComponentType
}

// Metro leaves a package that isn't installed as a require that throws: the app runs without it
function load(): Extension | null {
  try {
    return require('capy-enterprise/native').mount(host)
  } catch (err) {
    if (!/unknown module|Cannot find module/i.test(String(err))) {
      capture({ source: 'window', message: 'extension: ' + String(err) })
    }
    return null
  }
}

export const extension = load()

export const useRoomTag = extension?.useRoomTag ?? (() => null)
export const usePersonOrg = extension?.usePersonOrg ?? (() => null)
