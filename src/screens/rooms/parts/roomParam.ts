/* global __DEV__ */
import { useRoute } from '@react-navigation/native'
import { listedRooms, useRevision } from '../../../store/rooms'
import { roomOrder } from '../../../store/roomList'

export function useRoomId(): string | undefined {
  const route = useRoute<any>()
  useRevision()
  const id = route.params?.roomId
  if (typeof id !== 'string') return undefined
  if (__DEV__ && /^@\d+$/.test(id)) return roomOrder(listedRooms())[Number(id.slice(1))]?.id
  return id
}
