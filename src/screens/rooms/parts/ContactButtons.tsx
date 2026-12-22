import { useState } from 'react'
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { Button, Input, Sheet, T } from '../../../ui'
import { t } from '../../../i18n'
import type { ContactState } from '../../../lib/contacts'
import { TEXT, fitsLimit } from '../../../lib/limits'
import { directRoom, saveContact } from '../../../store/contacts'
import { listedRooms } from '../../../store/rooms'
import { runBusy, sayError } from '../actions'

const FIRST = TEXT.messageRequest || { min: 1, max: 1000 }

export function ContactButtons({
  personKey,
  name,
  state,
  editBack
}: {
  personKey: string
  name: string
  state: ContactState
  editBack?: string
}) {
  const navigation = useNavigation<any>()
  const [busy, setBusy] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)
  const open = (roomId: string) => navigation.navigate('chat.Chat', { roomId })
  const message = () => {
    const room = listedRooms().find((item) => item.direct?.key === personKey)
    if (room) return open(room.id)
    if (state !== 'mutual') return setWriting(true)
    runBusy(setBusy, 'message', async () => open(await directRoom(personKey)))
  }
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 8,
        marginTop: 8
      }}
    >
      <Button
        small
        kind='primary'
        icon='message'
        label={t('Message')}
        busy={busy === 'message'}
        onPress={message}
      />
      {state === 'mutual' ? (
        editBack ? (
          <Button
            small
            label={t('Edit contact')}
            onPress={() => navigation.navigate('rooms.Contact', { key: personKey, back: editBack })}
          />
        ) : null
      ) : state === 'sent' ? (
        <Button small kind='ghost' icon='check' label={t('Request sent')} disabled />
      ) : (
        <Button
          small
          icon='plus'
          label={state === 'asked' ? t('Accept') : t('Add contact')}
          busy={busy === 'add'}
          onPress={() => runBusy(setBusy, 'add', () => saveContact(personKey))}
        />
      )}
      <FirstMessage
        personKey={personKey}
        name={name}
        visible={writing}
        onClose={() => setWriting(false)}
        onSent={(roomId) => {
          setWriting(false)
          open(roomId)
        }}
      />
    </View>
  )
}

function FirstMessage({
  personKey,
  name,
  visible,
  onClose,
  onSent
}: {
  personKey: string
  name: string
  visible: boolean
  onClose: () => void
  onSent: (roomId: string) => void
}) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const clean = text.trim()
  const send = async () => {
    if (!clean || !fitsLimit(clean, FIRST) || sending) return
    setSending(true)
    try {
      const roomId = await directRoom(personKey, clean)
      setText('')
      onSent(roomId)
    } catch (err: any) {
      sayError(err?.message || 'Something went wrong. Try again.')
    } finally {
      setSending(false)
    }
  }
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={{ gap: 12, paddingHorizontal: 4, paddingBottom: 6 }}>
        <T size={20} weight={700} lineHeight={26} accessibilityRole='header'>
          {t('Message {name}', { name })}
        </T>
        <T size={14} muted>
          {t(
            'You aren’t contacts yet, so they get it as a message request. You can write again once they reply.'
          )}
        </T>
        <Input
          value={text}
          onChangeText={setText}
          placeholder={t('Write a first message')}
          accessibilityLabel={t('Write a first message')}
          limit={FIRST}
          multiline
          autoFocus
          style={{ minHeight: 88, alignItems: 'flex-start', paddingVertical: 10 }}
        />
        <Button
          wide
          kind='primary'
          label={t('Send')}
          disabled={!clean || !fitsLimit(clean, FIRST)}
          busy={sending}
          onPress={send}
        />
      </View>
    </Sheet>
  )
}
