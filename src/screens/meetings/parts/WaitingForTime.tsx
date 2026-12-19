// Upcoming's "Waiting for a time" (1.0.21, find a time): every room's proposals still open, at the
// top of the list, each with its title, its room, how many times and how many answered, and Answer
// (Pick a time for its organizer), which opens the room at the proposal's card. Not in the
// calendar: nothing has a date yet. Hidden when there are none.
import { useEffect } from 'react'
import { Pressable, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../../theme/theme'
import { Button, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import * as ballots from '../../../store/ballots'
import { getRoom } from '../../../store/rooms'
import { answeredOf, caseOf } from '../../../lib/proposals'
import { listedRooms, myKey, roomName } from '../state'
import { instantsOf } from '../ProposalCard'

export function WaitingForTime({ now }: { now: number }) {
  ballots.useBallots()
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const rooms = listedRooms()
  const ids = rooms.map((room) => room.id).join('\n')
  // every room's proposals, asked once the tab shows (the worker pushes them as they change)
  useEffect(() => {
    for (const id of ids ? ids.split('\n') : []) ballots.ask(id)
  }, [ids])
  const open = ballots
    .openProposals()
    .filter(({ proposal }) => caseOf(proposal, instantsOf(proposal), now) === 'open')
  if (open.length === 0) return null
  const me = myKey()
  const go = (roomId: string, id: string) => {
    const message = getRoom(roomId)?.history.find((item) => item.proposal?.id === id)
    navigation.navigate('chat.Chat', message ? { roomId, messageId: message.id } : { roomId })
  }
  return (
    <View>
      <T
        size={12}
        weight={600}
        color={theme.text4}
        accessibilityRole='header'
        style={{
          letterSpacing: 1.2,
          textTransform: 'uppercase',
          marginTop: 12,
          marginHorizontal: 20,
          marginBottom: 10
        }}
      >
        {t('Waiting for a time')}
      </T>
      <View style={{ paddingHorizontal: 20, gap: 8 }}>
        {open.map(({ roomId, proposal }) => {
          const { answered } = answeredOf(proposal)
          const meta = t('{count} times · {answered} answered', {
            count: proposal.slots.length,
            answered
          })
          const organizing = proposal.organizer === me
          return (
            <Pressable
              key={roomId + proposal.id}
              accessibilityRole='button'
              accessibilityLabel={[proposal.title, roomName(roomId), meta].join(', ')}
              onPress={() => go(roomId, proposal.id)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                padding: 12,
                borderRadius: 16,
                borderWidth: 1,
                borderStyle: 'dashed',
                borderColor: theme.borderStrong,
                backgroundColor: pressed ? theme.rowPressed : theme.surface
              })}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  backgroundColor: theme.accentSoft,
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <Icon name='cal' size={18} color={theme.accent} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight={700} numberOfLines={1}>
                  {proposal.title}
                </T>
                <T size={13} muted numberOfLines={1}>
                  {roomName(roomId) + ' · ' + meta}
                </T>
              </View>
              <Button
                label={organizing ? t('Pick a time') : t('Answer|times')}
                small
                kind={organizing ? 'primary' : 'default'}
                onPress={() => go(roomId, proposal.id)}
              />
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}
