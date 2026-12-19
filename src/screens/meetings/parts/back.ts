// The back button's label on iOS: the previous screen's title, as a native stack shows it
// ("Upcoming", "Rooms", the room's name); Android shows the arrow alone (src/ui TopBar)
import { useNavigation } from '@react-navigation/native'
import { t } from '../../../i18n'
import { roomName } from '../state'

const TABS: Record<string, string> = { rooms: 'Rooms', upcoming: 'Upcoming', settings: 'Settings' }

export function useBackLabel(): string {
  const navigation = useNavigation<any>()
  const state = navigation.getState?.()
  const previous = state?.routes?.[(state?.index ?? 0) - 1]
  if (!previous) return ''
  if (previous.name === 'Tabs') {
    const tabs = previous.state
    const tab = tabs?.routes?.[tabs.index ?? 0]?.name ?? 'rooms'
    return t(TABS[tab] ?? 'Rooms')
  }
  if (previous.name === 'meetings.Details') return t('Meeting')
  if (previous.name === 'meetings.Checkin') return t('Daily check-in')
  if (previous.name === 'rooms.Meetings') return t('Meetings')
  if (typeof previous.params?.roomId === 'string') return roomName(previous.params.roomId)
  return t('Back')
}
