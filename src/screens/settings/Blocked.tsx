// Privacy & security → Blocked people (0.0.4, NEXT-ROUND-MOBILE-0.0.4 D1/D2: Block on the phone, as
// Keet has it, for the stores' rules on what people write to each other): who this account blocked
// (the worker's contacts, 9.3, kept in the account for all your devices), each with the rooms you
// share and Unblock. A block hides their messages and calls on all your devices and keeps them out
// of the rooms you own or run; one is made from the person's card. No safety code or #tag here.
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import * as bus from '../../worker/bus'
import { Avatar, Button, Group, T } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { blockedOf, type Blocked as Person } from '../rooms/lib/blockRules'
import { Note, Page } from './parts/Page'

// The people this account blocked, kept fresh as the worker's contacts change
export function useBlocked() {
  const [people, setPeople] = useState<Person[] | null>(null)
  useEffect(() => {
    let live = true
    bus.request({ type: 'get-contacts' }, 'contacts').then(
      (reply) => live && setPeople(blockedOf(reply.contacts)),
      () => live && setPeople([])
    )
    return () => {
      live = false
    }
  }, [])
  bus.useWorker('contacts', (message) => setPeople(blockedOf(message.contacts)))
  return people
}

export default function Blocked() {
  const theme = useTheme()
  const people = useBlocked()
  const [busy, setBusy] = useState<string | null>(null)
  bus.useWorker(['contacts', 'error'], (message) => {
    if (message.type === 'contacts' || message.request === 'set-contact') setBusy(null)
  })
  return (
    <Page title={t('Blocked people')} back={t('Privacy & security')}>
      <Note style={{ marginTop: 8 }}>
        {t(
          'Their messages and calls are hidden on all your devices, and they’re kept out of the rooms you own or run. You block someone from their card in a room.'
        )}
      </Note>
      {people && people.length === 0 ? (
        <Note style={{ marginTop: 16 }} size={15}>
          {t('Nobody is blocked.')}
        </Note>
      ) : null}
      {people && people.length > 0 ? (
        <Group style={{ marginTop: 16 }}>
          {people.map((person) => (
            <View
              key={person.key}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 56,
                paddingVertical: 10,
                paddingHorizontal: theme.android ? 20 : 16,
                backgroundColor: theme.ios ? theme.surface : 'transparent'
              }}
            >
              <Avatar name={person.name} look={0} size={36} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight={600} numberOfLines={1}>
                  {person.name || t('Unnamed')}
                </T>
                {person.rooms.length > 0 ? (
                  <T size={13} muted numberOfLines={1}>
                    {person.rooms.map((room) => room.name).join(', ')}
                  </T>
                ) : null}
              </View>
              <Button
                small
                kind='ghost'
                label={t('Unblock')}
                disabled={busy !== null}
                busy={busy === person.key}
                onPress={() => {
                  setBusy(person.key)
                  bus.send({ type: 'set-contact', key: person.key, blocked: false })
                }}
              />
            </View>
          ))}
        </Group>
      ) : null}
    </Page>
  )
}
