import { memo, useCallback, useMemo, useState } from 'react'
import { Pressable, SectionList, View } from 'react-native'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  Avatar,
  Button,
  EmptyState,
  GroupHeader,
  IconButton,
  T,
  TopBar,
  Screen,
  lookOf
} from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import {
  matchesQuery,
  peopleSections,
  placeOf,
  shownName,
  type Contact,
  type Offer
} from '../../lib/contacts'
import {
  answerOffer,
  refreshContacts,
  saveContact,
  setContact,
  useContacts,
  useOffers
} from '../../store/contacts'
import { InviteCard } from '../chat/parts/InviteCard'
import { presenceOf, presenceWord } from './parts/Chips'
import { SearchField } from './parts/SearchField'
import { AddContactSheet } from './parts/AddContactSheet'
import { ContactsWait } from './parts/ContactsWait'
import { confirmBlock, runBusy } from './actions'

type Item = { offer: Offer } | { contact: Contact }

export function PeopleScreen() {
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const contacts = useContacts()
  const offers = useOffers()
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  useFocusEffect(useCallback(() => refreshContacts(), []))

  const groups = useMemo(() => peopleSections(contacts || [], query), [contacts, query])
  const sections = useMemo(
    () =>
      [
        {
          title: t('Requests'),
          data: offers
            .filter((offer) =>
              matchesQuery({ name: offer.from.name, nickname: '', tag: '' }, query)
            )
            .map((offer): Item => ({ offer }))
        },
        { title: t('Contacts'), data: groups.contacts.map((contact): Item => ({ contact })) },
        { title: t('Sent requests'), data: groups.sent.map((contact): Item => ({ contact })) },
        {
          title: t('People in your rooms'),
          data: groups.people.map((contact): Item => ({ contact }))
        }
      ].filter((section) => section.data.length > 0),
    [groups, offers, query]
  )

  const work = useCallback(
    (id: string, job: () => Promise<unknown>) => runBusy(setBusy, id, job),
    []
  )

  const answer = useCallback(
    (offer: Offer, accept: boolean) =>
      work(offer.id, async () => {
        const roomId = await answerOffer(offer.id, accept)
        if (accept && roomId) navigation.navigate('chat.Chat', { roomId })
      }),
    [work, navigation]
  )
  const ask = useCallback((key: string) => work(key, () => saveContact(key)), [work])
  const cancel = useCallback(
    (contact: Contact) => work(contact.key, () => setContact(contact.key, { saved: false })),
    [work]
  )
  const block = useCallback(
    async (offer: Offer) => {
      if (!(await confirmBlock(offer.from.name || offer.from.key.slice(0, 4)))) return
      work(offer.id, () => setContact(offer.from.key, { blocked: true }))
    },
    [work]
  )
  const open = useCallback(
    (key: string) => navigation.navigate('rooms.Contact', { key, back: t('People') }),
    [navigation]
  )

  if (contacts === null) return <ContactsWait back={t('Rooms')} title={t('People')} />
  const empty = sections.length === 0 && !query
  return (
    <Screen>
      <TopBar
        back={t('Rooms')}
        title={t('People')}
        actions={
          <IconButton
            name='plus'
            label={t('Add contact')}
            variant='accent'
            onPress={() => setAdding(true)}
          />
        }
      />
      {empty ? (
        <EmptyState
          title={t('No contacts yet')}
          text={t('Add someone from a room, or share your contact link.')}
        >
          <Button
            small
            kind='primary'
            icon='plus'
            label={t('Add contact')}
            onPress={() => setAdding(true)}
            style={{ marginTop: 10 }}
          />
        </EmptyState>
      ) : (
        <SectionList<Item>
          sections={sections}
          keyExtractor={(item) => ('offer' in item ? item.offer.id : item.contact.key)}
          renderSectionHeader={({ section }) => <GroupHeader>{section.title}</GroupHeader>}
          renderItem={({ item }) =>
            'offer' in item ? (
              <OfferRow
                offer={item.offer}
                from={contacts?.find((contact) => contact.key === item.offer.from.key)}
                busy={busy !== null}
                onAnswer={answer}
                onAdd={ask}
                onBlock={block}
              />
            ) : (
              <PersonRow
                contact={item.contact}
                busy={busy === item.contact.key}
                locked={busy !== null}
                onOpen={open}
                onAdd={ask}
                onCancel={cancel}
              />
            )
          }
          extraData={busy}
          stickySectionHeadersEnabled={false}
          ListHeaderComponent={
            <SearchField value={query} onChange={setQuery} label={t('Search people')} />
          }
          ListEmptyComponent={
            query ? (
              <T muted size={14} align='center' style={{ marginTop: 24, marginHorizontal: 20 }}>
                {t('Nobody matches “{query}”.', { query })}
              </T>
            ) : undefined
          }
          contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 24 + insets.bottom }}
          keyboardShouldPersistTaps='handled'
          keyboardDismissMode='on-drag'
        />
      )}
      <AddContactSheet
        visible={adding}
        onClose={() => setAdding(false)}
        onSaved={(key) => {
          setAdding(false)
          open(key)
        }}
      />
    </Screen>
  )
}

const ROW = {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 12,
  paddingVertical: 10,
  paddingHorizontal: 10,
  borderRadius: 14
} as const

const OfferRow = memo(function OfferRow({
  offer,
  from,
  busy,
  onAnswer,
  onAdd,
  onBlock
}: {
  offer: Offer
  from: Contact | undefined
  busy: boolean
  onAnswer: (offer: Offer, accept: boolean) => void
  onAdd: (key: string) => void
  onBlock: (offer: Offer) => void
}) {
  const name = offer.from.name || offer.from.key.slice(0, 4)
  const button = (label: string, kind: 'primary' | 'ghost' | undefined, onPress: () => void) => (
    <Button
      small
      kind={kind}
      label={label}
      accessibilityLabel={label + ', ' + name}
      disabled={busy}
      onPress={onPress}
    />
  )
  const face = (
    <Avatar name={name} look={from?.look ?? lookOf(offer.from.key)} photo={from?.photo} size={40} />
  )
  if (offer.kind === 'room' && offer.invite) {
    return (
      <View style={{ paddingVertical: 8, paddingHorizontal: 10 }}>
        <T size={14} muted numberOfLines={2}>
          {t('{name} invited you', { name })}
        </T>
        <InviteCard
          card={offer.invite}
          mine={false}
          onLongPress={() => {}}
          actions={
            <View
              style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 6, marginTop: 8 }}
            >
              {button(t('Decline'), 'ghost', () => onAnswer(offer, false))}
              {button(t('Join room'), 'primary', () => onAnswer(offer, true))}
            </View>
          }
        />
      </View>
    )
  }
  if (offer.kind === 'contact') {
    return (
      <View style={ROW}>
        {face}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T weight={700} numberOfLines={1}>
            {name}
          </T>
          <T size={14} muted numberOfLines={2} style={{ marginTop: 2 }}>
            {t('Wants to add you as a contact')}
          </T>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {button(t('Ignore'), 'ghost', () => onAnswer(offer, false))}
          {button(t('Accept'), 'primary', () => onAnswer(offer, true))}
        </View>
      </View>
    )
  }
  return (
    <View style={{ paddingVertical: 10, paddingHorizontal: 10, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {face}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T weight={700} numberOfLines={1}>
            {name}
          </T>
          <T size={14} muted numberOfLines={1} style={{ marginTop: 2 }}>
            {t('Message request')}
          </T>
        </View>
      </View>
      {offer.text ? (
        <T size={15} numberOfLines={6} selectable>
          {offer.text}
        </T>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {button(t('Reply'), 'primary', () => onAnswer(offer, true))}
        {from?.state === 'sent' || from?.state === 'mutual'
          ? null
          : button(t('Add contact'), undefined, () => onAdd(offer.from.key))}
        {button(t('Ignore'), 'ghost', () => onAnswer(offer, false))}
        {button(t('Block'), 'ghost', () => onBlock(offer))}
      </View>
    </View>
  )
})

const PersonRow = memo(function PersonRow({
  contact,
  busy,
  locked,
  onOpen,
  onAdd,
  onCancel
}: {
  contact: Contact
  busy: boolean
  locked: boolean
  onOpen: (key: string) => void
  onAdd: (key: string) => void
  onCancel: (contact: Contact) => void
}) {
  const theme = useTheme()
  const name = shownName(contact)
  const line =
    contact.state === 'mutual'
      ? [contact.nickname ? contact.name : '', presenceWord(contact)].filter(Boolean).join(' · ')
      : contact.state === 'sent'
        ? t('Request sent')
        : placeOf(contact)
  const action =
    contact.state === 'sent'
      ? { label: t('Cancel'), run: () => onCancel(contact) }
      : contact.state
        ? null
        : { label: t('Add contact'), run: () => onAdd(contact.key) }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={line ? name + ', ' + line : name}
        onPress={() => onOpen(contact.key)}
        style={({ pressed }) => ({
          ...ROW,
          flex: 1,
          minWidth: 0,
          backgroundColor: pressed ? theme.surfaceSelected : 'transparent'
        })}
      >
        <Avatar
          name={contact.name || contact.tag}
          look={contact.look}
          photo={contact.photo}
          size={40}
          presence={
            contact.state === 'mutual' || contact.rooms.length > 0 ? presenceOf(contact) : undefined
          }
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T weight={700} numberOfLines={1}>
            {name}
          </T>
          {line ? (
            <T size={14} muted numberOfLines={1} style={{ marginTop: 2 }}>
              {line}
            </T>
          ) : null}
        </View>
      </Pressable>
      {action ? (
        <Button
          small
          kind={contact.state === 'sent' ? 'ghost' : undefined}
          label={action.label}
          accessibilityLabel={action.label + ', ' + name}
          busy={busy}
          disabled={locked && !busy}
          onPress={action.run}
          style={{ marginEnd: 10 }}
        />
      ) : null}
    </View>
  )
})
