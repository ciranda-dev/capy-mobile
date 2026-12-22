import { useState } from 'react'
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Avatar, T, lookOf } from '../../../ui'
import { useMe } from '../../../store/me'
import { shownName } from '../../../lib/contacts'
import { directRoom, saveContact, useContacts } from '../../../store/contacts'
import { runBusy } from '../../rooms/actions'
import { CardButton } from './InviteCard'

export function ContactCard({
  personKey,
  link,
  mine,
  onLongPress
}: {
  personKey: string
  link: string | null
  mine: boolean
  onLongPress: () => void
}) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const me = useMe()
  const contact = useContacts()?.find((item) => item.key === personKey)
  const [busy, setBusy] = useState<string | null>(null)
  const name = contact ? shownName(contact) : personKey.slice(0, 4)
  const ink = mine ? theme.onAccent : theme.text
  const shown = me.me?.key !== personKey && !contact?.blocked
  const state = contact?.state ?? null
  const label =
    state === 'mutual'
      ? t('Message')
      : state === 'sent'
        ? t('Request sent')
        : state === 'asked'
          ? t('Accept')
          : t('Add contact')
  const press = () =>
    runBusy(setBusy, 'card', async () => {
      if (state === 'mutual') {
        navigation.navigate('chat.Chat', { roomId: await directRoom(personKey) })
      } else {
        await saveContact(link || personKey)
      }
    })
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
        <Avatar
          name={contact?.name || name}
          look={contact?.look ?? lookOf(personKey)}
          photo={contact?.photo}
          size={40}
        />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <T size={12} color={ink} numberOfLines={1} style={{ opacity: 0.72 }}>
            {t('Contact')}
          </T>
          <T size={14} weight={700} color={ink} numberOfLines={1}>
            {name}
          </T>
        </View>
      </View>
      {shown ? (
        <CardButton
          label={label}
          accessibilityLabel={label + ', ' + name}
          mine={mine}
          onPress={busy || state === 'sent' ? undefined : press}
          onLongPress={onLongPress}
        />
      ) : null}
    </View>
  )
}
