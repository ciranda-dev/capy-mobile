// a room this device doesn't have yet may still come with the next list of rooms
export function chatState(room: { name: string | null } | null, listed: boolean) {
  if (room && room.name !== null) return 'ready'
  return listed ? 'missing' : 'loading'
}
