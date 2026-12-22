import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Avatar, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import type { Room } from '../../../store/rooms'
import { isHuddle } from '../lib/ringRules'
import { nameOf, who } from '../state/calls'
import { openCall } from '../state/session'

const FACES = 4

export function HuddleBar({ room }: { room: Room }) {
  const theme = useTheme()
  const people = Array.isArray(room.call) ? room.call : []
  if (room.banned || !isHuddle(people) || people.some((person) => person?.me)) return null
  const names = people
    .map((person) => (person.mine ? t('you') : nameOf(room.id, person.key)))
    .join(', ')
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={t('Join the huddle, {count} in it', { count: people.length })}
      accessibilityHint={t('In the huddle: {names}', { names })}
      onPress={() => openCall(room.id, { huddle: true })}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 52,
        marginTop: 8,
        marginHorizontal: 12,
        marginBottom: 6,
        paddingVertical: 8,
        paddingStart: 12,
        paddingEnd: 8,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: theme.successBorder,
        backgroundColor: pressed ? theme.rowPressed : theme.successSoft
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {people.slice(0, FACES).map((person, i) => {
          const one = who(room.id, person.key)
          return (
            <View
              key={person.key + (person.mine ? ':mine' : '')}
              style={{
                marginStart: i === 0 ? 0 : -8,
                borderRadius: 15,
                borderWidth: 2,
                borderColor: theme.successSoft
              }}
            >
              <Avatar name={one.name || one.tag} look={one.look} photo={one.photo} size={26} />
            </View>
          )
        })}
        {people.length > FACES ? (
          <T size={12} mono color={theme.success} style={{ marginStart: 4 }}>
            {t('+{count}', { count: people.length - FACES })}
          </T>
        ) : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14} weight={700} color={theme.success} numberOfLines={1}>
          {t('Huddle')}
        </T>
        <T size={13} color={theme.text2} numberOfLines={1}>
          {names}
        </T>
      </View>
      <View
        style={{
          minHeight: 36,
          paddingHorizontal: 14,
          borderRadius: 18,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          backgroundColor: theme.btnJoinBg
        }}
      >
        <Icon name='phone' size={16} color={theme.btnJoinInk} />
        <T size={14} weight={700} color={theme.btnJoinInk}>
          {t('Join')}
        </T>
      </View>
    </Pressable>
  )
}
