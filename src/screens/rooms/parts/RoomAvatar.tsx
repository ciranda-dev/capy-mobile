import { View } from 'react-native'
import { Avatar, Icon, lookOf } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { roomLook, roomTitle, type Room } from '../../../store/rooms'
import { extension } from '../../../extension'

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
  const Mark = extension?.RoomMark
  if (Mark) {
    return (
      <View>
        <Plain room={room} size={size} online={online} background={background} />
        <Mark roomId={room.id} size={size} />
      </View>
    )
  }
  return <Plain room={room} size={size} online={online} background={background} />
}

function Plain({
  room,
  size,
  online,
  background
}: {
  room: Room
  size: number
  online: boolean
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
  const person = room.direct ? room.members.get(room.direct.key) : null
  return (
    <Avatar
      name={roomTitle(room)}
      look={room.direct ? (person?.look ?? lookOf(room.direct.key)) : roomLook(room)}
      photo={room.direct ? person?.photo : room.photo}
      size={size}
      presence={online ? 'active' : null}
      background={background}
    />
  )
}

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
