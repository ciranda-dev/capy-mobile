// A room's face: its picture (1.0.8) or its letter on the colour of its name; a secure room is the
// red lock on the quiet surface (the design's B1), and a dot says someone else in it is online
import { View } from 'react-native'
import { Avatar, Icon } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { roomLook, type Room } from '../../../store/rooms'

export function RoomAvatar({
  room,
  size = 50,
  online = false,
  background
}: {
  room: Room
  size?: number
  online?: boolean
  background?: string
}) {
  const theme = useTheme()
  if (room.secure && !room.photo) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.surface2,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name='lock' color={theme.danger} size={Math.round(size * 0.44)} />
      </View>
    )
  }
  return (
    <Avatar
      name={room.name}
      look={roomLook(room)}
      photo={room.photo}
      size={size}
      presence={online ? 'active' : null}
      background={background}
    />
  )
}

// The quiet round mark of a row that isn't a room yet (a join that waits): a clock, or a spinner
export function MarkAvatar({ children, size = 50 }: { children: React.ReactNode; size?: number }) {
  const theme = useTheme()
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: theme.surface2,
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      {children}
    </View>
  )
}
