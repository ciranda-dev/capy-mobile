// Report a message or a person to the room's owner and admins (0.0.4, NEXT-ROUND-MOBILE-0.0.4 D1/D2:
// as Keet has it, for Apple's 1.2 and Google Play's rules on what people write to each other). From
// a message's sheet (Report) or a member's card. One reason (the worker's list), a note if you want,
// and Send: the worker seals it in the room for the devices of the owner and the admins alone
// (capy-worker's reports.js), never the reported person's. There is no server: it goes in the room,
// encrypted, like everything else. The page says who can read it and nothing it can't keep.
import { useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useNavigation, useRoute } from '@react-navigation/native'
import * as bus from '../../worker/bus'
import { Button, CheckMark, Group, GroupHeader, Input, Screen, T, TopBar } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { TEXT, fitsLimit } from '../../lib/limits'
import { useRoom } from '../../store/rooms'
import { REASONS, mayReportPerson, type Reason } from './lib/reportRules'
import { sayError } from './actions'
import { snack } from './parts/Snack'
import { useRoomId } from './parts/roomParam'

// What a note may be, as the worker holds it (capy-worker's limits.TEXT.reportNote)
const NOTE = TEXT.reportNote

export function ReportScreen() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const route = useRoute<any>()
  const room = useRoom(useRoomId())
  const key = String(route.params?.key || '')
  const messageId = typeof route.params?.messageId === 'string' ? route.params.messageId : null
  const [reason, setReason] = useState<Reason | null>(null)
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const member = room?.members.get(key)
  const message = messageId ? room?.history.find((item) => item.id === messageId) : null
  if (!room || !mayReportPerson(room, member ?? { key })) {
    return (
      <Screen>
        <TopBar back={t('Back')} title={t('Report|abuse')} />
      </Screen>
    )
  }
  const name = member?.name || t('Unnamed')
  const fits = !NOTE || fitsLimit(note, NOTE)
  const send = async () => {
    if (!reason || sending || !fits) return
    setSending(true)
    try {
      await bus.request(
        { type: 'report', roomId: room.id, key, messageId, reason, note: note.trim() },
        'reported'
      )
      snack(t('Report sent to the room’s owner and admins'))
      if (navigation.canGoBack()) navigation.goBack()
    } catch (err) {
      setSending(false)
      sayError(err instanceof Error ? err.message : String(err))
    }
  }
  const quoted = message && typeof message.text === 'string' ? message.text.trim() : ''
  return (
    <Screen>
      <TopBar
        back={t('Back')}
        title={messageId ? t('Report message') : t('Report {name}', { name })}
      />
      <ScrollView keyboardShouldPersistTaps='handled' contentContainerStyle={{ paddingBottom: 32 }}>
        {quoted ? (
          <View
            style={{
              marginHorizontal: 20,
              marginTop: 8,
              paddingVertical: 10,
              paddingHorizontal: 14,
              borderRadius: theme.android ? 12 : 14,
              borderStartWidth: 3,
              borderStartColor: theme.accentBorder,
              backgroundColor: theme.surface2
            }}
          >
            <T size={12} weight={600} muted>
              {name}
            </T>
            <T size={14} numberOfLines={4} style={{ marginTop: 2 }}>
              {quoted}
            </T>
          </View>
        ) : null}
        <GroupHeader>{t('What’s wrong?')}</GroupHeader>
        <Group>
          {REASONS.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole='radio'
              accessibilityState={{ checked: reason === item.id }}
              accessibilityLabel={t(item.label)}
              onPress={() => setReason(item.id)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 52,
                paddingVertical: theme.android ? 14 : 10,
                paddingHorizontal: theme.android ? 20 : 16,
                backgroundColor: pressed
                  ? theme.rowPressed
                  : theme.ios
                    ? theme.surface
                    : 'transparent'
              })}
            >
              <CheckMark on={reason === item.id} round />
              <T size={15} weight={500} style={{ flex: 1 }}>
                {t(item.label)}
              </T>
            </Pressable>
          ))}
        </Group>
        <View style={{ marginHorizontal: 20, marginTop: 20 }}>
          <Input
            value={note}
            onChangeText={setNote}
            placeholder={t('Add a note (optional)')}
            accessibilityLabel={t('Add a note (optional)')}
            limit={NOTE}
            multiline
            style={{ minHeight: 88, alignItems: 'flex-start', paddingVertical: 10 }}
          />
        </View>
        <T size={13} muted style={{ marginHorizontal: 20, marginTop: 12 }}>
          {t(
            'Only the room’s owner and admins can open this report, on their own devices; {name} can’t, and Capy shows nobody else that you sent one.',
            { name }
          )}
        </T>
        <View style={{ marginHorizontal: 20, marginTop: 20 }}>
          <Button
            wide
            kind='primary'
            label={t('Send report')}
            disabled={!reason || !fits}
            busy={sending}
            onPress={send}
          />
        </View>
      </ScrollView>
    </Screen>
  )
}
