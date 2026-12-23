import type { ReactNode } from 'react'
import { Image, Pressable, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Icon, T } from '../../../ui'
import { useDevPress } from '../../../dev/press'
import { getRoom, join, joinedRoom, useJoining } from '../../../store/rooms'
import { inviteButton, type InviteCard as Card } from '../../../lib/invite'

const CAPY = require('../../../../assets/icon.png')

export function InviteCard({
  card,
  mine,
  onLongPress,
  actions
}: {
  card: Card
  mine: boolean
  onLongPress: () => void
  actions?: ReactNode
}) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const joining = useJoining()
  const button = inviteButton(card, {
    joining: joining?.invite ?? null,
    joined: joinedRoom(card.invite),
    listed: (id) => typeof getRoom(id)?.name === 'string'
  })
  const ink = mine ? theme.onAccent : theme.text
  const label =
    button.kind === 'open'
      ? t('Open room')
      : button.kind === 'joining'
        ? t('Joining…')
        : t('Join room')
  const press =
    button.kind === 'open'
      ? () => navigation.navigate('chat.Chat', { roomId: button.roomId })
      : button.kind === 'join'
        ? () => {
            join(card.invite)
            navigation.navigate('rooms.Waiting')
          }
        : undefined
  useDevPress(label, actions ? undefined : press)
  return (
    <View
      style={{
        marginTop: 8,
        padding: 8,
        paddingEnd: 10,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: mine ? 'rgba(255,255,255,0.22)' : theme.border,
        backgroundColor: mine ? 'rgba(255,255,255,0.14)' : theme.surface2
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Image
          source={card.photo ? { uri: card.photo } : CAPY}
          style={{ width: 56, height: 56, borderRadius: 8 }}
        />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, opacity: 0.72 }}>
            {card.secure ? <Icon name='lock' size={12} color={ink} /> : null}
            <T size={12} color={ink} numberOfLines={1}>
              {card.secure ? t('Secure room') : t('Room invite')}
            </T>
          </View>
          <T size={14} weight={700} color={ink} numberOfLines={2}>
            {card.name || t('Capy room')}
          </T>
        </View>
      </View>
      {actions ?? (
        <CardButton label={label} mine={mine} onPress={press} onLongPress={onLongPress} />
      )}
    </View>
  )
}

export function CardButton({
  label,
  mine,
  onPress,
  onLongPress,
  accessibilityLabel
}: {
  label: string
  mine: boolean
  onPress?: () => void
  onLongPress: () => void
  accessibilityLabel?: string
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => ({
        marginTop: 8,
        minHeight: 36,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: theme.android ? 999 : 10,
        backgroundColor: mine
          ? pressed
            ? 'rgba(255,255,255,0.28)'
            : 'rgba(255,255,255,0.18)'
          : !onPress
            ? theme.btnPrimaryBgOff
            : pressed
              ? theme.btnPrimaryBgActive
              : theme.accent
      })}
    >
      <T
        size={14}
        weight={600}
        color={mine || onPress ? theme.onAccent : theme.btnPrimaryInkOff}
        numberOfLines={1}
      >
        {label}
      </T>
    </Pressable>
  )
}
