import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { StackActions, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native'
import {
  Avatar,
  Button,
  Cell,
  Group,
  GroupHeader,
  Input,
  Screen,
  Sheet,
  T,
  TopBar,
  confirm
} from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { TEXT, cleanName, fitsLimit } from '../../lib/limits'
import { shownName, type Contact } from '../../lib/contacts'
import { addToRoom, refreshContacts, setContact, useContacts } from '../../store/contacts'
import {
  getRoom,
  isOwner,
  listedRooms,
  presentMembers,
  roomTitle,
  useRevision,
  type Room
} from '../../store/rooms'
import { presenceOf, presenceWord } from './parts/Chips'
import { RoomAvatar } from './parts/RoomAvatar'
import { sayAdds } from './parts/AddPeopleSheet'
import { snack } from './parts/Snack'
import { ContactButtons } from './parts/ContactButtons'
import { ContactsWait } from './parts/ContactsWait'
import { confirmBlock, runBusy, sayError } from './actions'

const NICKNAME = TEXT.contactName
const NOTE = TEXT.contactNote

export function ContactScreen() {
  const route = useRoute<any>()
  const navigation = useNavigation<any>()
  const contacts = useContacts()
  const key = String(route.params?.key || '')
  const contact = contacts?.find((item) => item.key === key && !item.blocked)
  useFocusEffect(useCallback(() => refreshContacts(), []))
  useEffect(() => {
    if (!contacts || contact) return
    if (navigation.canGoBack()) navigation.goBack()
    else navigation.dispatch(StackActions.replace('rooms.People'))
  }, [contacts, contact, navigation])
  const back = route.params?.back || t('Back')
  if (!contacts) return <ContactsWait back={back} title={t('Contact')} />
  if (!contact) return <Screen>{null}</Screen>
  return <Card key={contact.key} contact={contact} back={back} />
}

function Card({ contact, back }: { contact: Contact; back: string }) {
  useRevision()
  const navigation = useNavigation<any>()
  const [busy, setBusy] = useState<string | null>(null)
  const [nickname, setNickname] = useState(contact.nickname)
  const [note, setNote] = useState(contact.note)
  const [picking, setPicking] = useState(false)
  const name = shownName(contact)
  const changed = cleanName(nickname) !== contact.nickname || note.trim() !== contact.note
  const fits = fitsLimit(nickname, NICKNAME) && (!NOTE || fitsLimit(note, NOTE))
  const rooms = roomsFor(contact)

  const run = (which: string, job: () => Promise<unknown>) => runBusy(setBusy, which, job)
  const keep = () =>
    run('keep', async () => {
      await setContact(contact.key, { nickname, note })
      setNickname(cleanName(nickname))
      setNote(note.trim())
      snack(t('Saved'))
    })
  const remove = async () => {
    const ok =
      contact.state === 'sent' ||
      (await confirm({
        title: t('Remove {name} from your contacts?', { name }),
        message: t('They aren’t told.'),
        action: t('Remove contact'),
        destructive: true
      }))
    if (ok) run('remove', () => setContact(contact.key, { saved: false }))
  }
  const block = async () => {
    if (await confirmBlock(name)) run('block', () => setContact(contact.key, { blocked: true }))
  }

  return (
    <Screen>
      <TopBar back={back} title={name} />
      <ScrollView keyboardShouldPersistTaps='handled' contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ alignItems: 'center', gap: 6, paddingTop: 8, paddingHorizontal: 20 }}>
          <Avatar
            name={contact.name || contact.tag}
            look={contact.look}
            photo={contact.photo}
            size={96}
            presence={presenceOf(contact)}
          />
          <T size={22} weight={800} align='center' accessibilityRole='header'>
            {name}
          </T>
          {contact.nickname && contact.name ? (
            <T size={15} muted align='center'>
              {contact.name}
            </T>
          ) : null}
          <T size={14} muted align='center'>
            {[presenceWord(contact), ...contact.orgs].join(' · ')}
          </T>
          <ContactButtons personKey={contact.key} name={name} state={contact.state} />
        </View>

        {contact.saved ? (
          <>
            <GroupHeader>{t('Only you see these')}</GroupHeader>
            <View style={{ marginHorizontal: 20, gap: 10 }}>
              <Input
                value={nickname}
                onChangeText={setNickname}
                placeholder={t('Nickname')}
                accessibilityLabel={t('Nickname')}
                limit={NICKNAME}
                returnKeyType='done'
              />
              <Input
                value={note}
                onChangeText={setNote}
                placeholder={t('Note')}
                accessibilityLabel={t('Note')}
                limit={NOTE}
                multiline
                style={{ minHeight: 88, alignItems: 'flex-start', paddingVertical: 10 }}
              />
              {changed ? (
                <Button
                  wide
                  kind='primary'
                  label={t('Save')}
                  disabled={!fits}
                  busy={busy === 'keep'}
                  onPress={keep}
                />
              ) : null}
            </View>
          </>
        ) : null}

        {contact.rooms.length > 0 ? (
          <>
            <GroupHeader>{t('Rooms you share')}</GroupHeader>
            <Group>
              {contact.rooms.map((room) => (
                <Cell
                  key={room.id}
                  title={titleOf(room)}
                  chevron
                  onPress={() => navigation.navigate('chat.Chat', { roomId: room.id })}
                />
              ))}
            </Group>
          </>
        ) : null}

        <Group style={{ marginTop: 24 }}>
          {contact.state === 'mutual' && rooms.length > 0 ? (
            <Cell icon='plus' title={t('Add to room')} onPress={() => setPicking(true)} />
          ) : null}
          {contact.state === 'mutual' || contact.state === 'sent' ? (
            <Cell
              icon='x'
              danger
              title={contact.state === 'sent' ? t('Cancel request') : t('Remove contact')}
              onPress={remove}
            />
          ) : null}
          <Cell icon='eye-off' danger title={t('Block {name}', { name })} onPress={block} />
        </Group>
      </ScrollView>
      <RoomPick
        contact={contact}
        rooms={rooms}
        visible={picking}
        onClose={() => setPicking(false)}
      />
    </Screen>
  )
}

// a direct room is named for the other person here, as in the rooms list
function titleOf(room: { id: string; name?: string | null }) {
  const here = getRoom(room.id)
  return (here && here.name !== null && roomTitle(here)) || room.name || t('Room')
}

function roomsFor(contact: Contact) {
  return listedRooms().filter(
    (room) =>
      !room.banned &&
      !room.direct?.waiting &&
      !room.syncing &&
      !room.waiting &&
      !room.refused &&
      !room.broken &&
      (!room.secure || isOwner(room)) &&
      !contact.adding.includes(room.id) &&
      !presentMembers(room).some((member) => member.key === contact.key)
  )
}

function RoomPick({
  contact,
  rooms,
  visible,
  onClose
}: {
  contact: Contact
  rooms: Room[]
  visible: boolean
  onClose: () => void
}) {
  const theme = useTheme()
  const add = async (room: Room) => {
    onClose()
    try {
      sayAdds(await addToRoom(room.id, [contact.key]), room, () => shownName(contact))
    } catch (err: any) {
      sayError(err?.message || 'Something went wrong. Try again.')
    }
  }
  return (
    <Sheet visible={visible} onClose={onClose} scroll>
      <T
        size={20}
        weight={700}
        lineHeight={26}
        accessibilityRole='header'
        style={{ paddingHorizontal: 4, paddingBottom: 8 }}
      >
        {t('Add to room')}
      </T>
      {rooms.map((room) => (
        <Pressable
          key={room.id}
          accessibilityRole='button'
          accessibilityLabel={roomTitle(room) || t('Room')}
          onPress={() => add(room)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            minHeight: 52,
            paddingVertical: 8,
            paddingHorizontal: 4,
            borderRadius: 12,
            backgroundColor: pressed ? theme.rowPressed : 'transparent'
          })}
        >
          <RoomAvatar room={room} size={36} />
          <T weight={600} numberOfLines={1} style={{ flex: 1 }}>
            {roomTitle(room) || t('Room')}
          </T>
        </Pressable>
      ))}
    </Sheet>
  )
}
