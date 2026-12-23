import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { Avatar, Button, CheckMark, Sheet, T } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { matchesQuery, shownName, type Contact } from '../../../lib/contacts'
import { addToRoom } from '../../../store/contacts'
import { roomTitle, type Room } from '../../../store/rooms'
import { snack } from './Snack'
import { SearchField } from './SearchField'
import { sayError } from '../actions'

const MAX_ADD = 64

export function sayAdds(
  { added, already }: { added: string[]; already: string[] },
  room: Room,
  nameOf: (key: string) => string
) {
  if (added.length === 0 && already.length > 0) {
    snack(t('Already in {room}', { room: roomTitle(room) || t('this room') }))
  } else if (added.length === 1) {
    snack(t('Invite sent to {name}', { name: nameOf(added[0]) }))
  } else if (added.length > 1) {
    snack(t('Invites sent to {count} people', { count: added.length }))
  }
}

export function AddPeopleSheet({
  room,
  people,
  visible,
  onClose
}: {
  room: Room
  people: Contact[]
  visible: boolean
  onClose: () => void
}) {
  const theme = useTheme()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const shown = people.filter((person) => matchesQuery(person, query))
  const toggle = (key: string) => {
    const next = new Set(picked)
    if (next.has(key)) next.delete(key)
    else if (next.size < MAX_ADD) next.add(key)
    setPicked(next)
  }
  const add = async () => {
    const chosen = people.filter((person) => picked.has(person.key))
    if (chosen.length === 0) return
    setBusy(true)
    try {
      const result = await addToRoom(
        room.id,
        chosen.map((person) => person.key)
      )
      sayAdds(result, room, (key) => {
        const person = chosen.find((item) => item.key === key)
        return person ? shownName(person) : key.slice(0, 4)
      })
      setPicked(new Set())
      onClose()
    } catch (err: any) {
      sayError(err?.message || 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet visible={visible} onClose={onClose} scroll>
      <View style={{ gap: 4, paddingHorizontal: 4, paddingBottom: 6 }}>
        <T size={20} weight={700} lineHeight={26} accessibilityRole='header'>
          {t('Add people')}
        </T>
        <T size={14} muted style={{ paddingBottom: 6 }}>
          {t('They get an invite, and join when they accept it.')}
        </T>
        <SearchField
          value={query}
          onChange={setQuery}
          label={t('Search people')}
          style={{ marginHorizontal: 0, marginTop: 0 }}
        />
        {query && shown.length === 0 ? (
          <T muted size={14} align='center' style={{ marginVertical: 16 }}>
            {t('Nobody matches “{query}”.', { query })}
          </T>
        ) : null}
        {shown.map((person) => {
          const name = shownName(person)
          const waiting = person.adding.includes(room.id)
          const on = waiting || picked.has(person.key)
          const off = waiting || (!on && picked.size >= MAX_ADD)
          const line = waiting ? t('Invite sent') : person.orgs.join(', ')
          return (
            <Pressable
              key={person.key}
              accessibilityRole='checkbox'
              accessibilityState={{ checked: on, disabled: off }}
              accessibilityLabel={line ? name + ', ' + line : name}
              disabled={off}
              onPress={() => toggle(person.key)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 52,
                paddingVertical: 8,
                borderRadius: 12,
                opacity: off ? 0.6 : 1,
                backgroundColor: pressed ? theme.rowPressed : 'transparent'
              })}
            >
              <CheckMark on={on} />
              <Avatar
                name={person.name || person.tag}
                look={person.look}
                photo={person.photo}
                size={36}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight={600} numberOfLines={1}>
                  {name}
                </T>
                {line ? (
                  <T size={13} muted numberOfLines={1}>
                    {line}
                  </T>
                ) : null}
              </View>
            </Pressable>
          )
        })}
        <Button
          wide
          kind='primary'
          label={t('Send invites')}
          disabled={picked.size === 0}
          busy={busy}
          onPress={add}
          style={{ marginTop: 8 }}
        />
      </View>
    </Sheet>
  )
}
