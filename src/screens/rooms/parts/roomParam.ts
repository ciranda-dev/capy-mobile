/* global __DEV__ */
// The room a screen of this area shows, from its route's roomId. In a dev build a dev link can name
// a room by its place in the Rooms list ('@0' the top one, '@1' the next), since nobody reading a
// simulator's screen knows a room's id (capy://dev/rooms.Info?roomId=@0)
import { useRoute } from '@react-navigation/native'
import { listedRooms, roomOrder, useRevision } from '../../../store/rooms'

export function useRoomId(): string | undefined {
  const route = useRoute<any>()
  useRevision()
  const id = route.params?.roomId
  if (typeof id !== 'string') return undefined
  if (__DEV__ && /^@\d+$/.test(id)) return roomOrder(listedRooms())[Number(id.slice(1))]?.id
  return id
}
