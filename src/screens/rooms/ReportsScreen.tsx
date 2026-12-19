// Room info → Reports, for the room's owner and admins (0.0.4, NEXT-ROUND-MOBILE-0.0.4 D2): what the
// people in the room reported to them, newest first, each with who reported whom, why, their note
// and the message while it's there; and what to do about it, as the members list says this phone
// may (reportRules.reportActions): delete the message for everyone, mute the person (which deletes
// all they wrote in the room, so it asks first, as their card does), remove them from the room, or
// let the report go on this phone (Dismiss). Each goes to the worker, which checks it again. The
// desktop lists the same reports for admins on a computer. Since 1.0.21 a report keeps the text as
// it was when it was sent, so an edit after it hides nothing: the card says what the text is and,
// under it, "Edited since", with a tap to what the message says now.
import { useEffect, useState } from 'react'
import { I18nManager, Pressable, ScrollView, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import * as bus from '../../worker/bus'
import { Button, EmptyState, Group, Icon, Screen, Spinner, T, TopBar, confirm } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { sinceOf } from '../../store/format'
import { mayRun, useRoom, type Room } from '../../store/rooms'
import {
  editedSinceOf,
  reasonLabel,
  reportActions,
  snapshotLine,
  type Report
} from './lib/reportRules'
import { useReports } from './reports'
import { useRoomId } from './parts/roomParam'

export function ReportsScreen() {
  const navigation = useNavigation<any>()
  const room = useRoom(useRoomId())
  const runs = !!room && !room.secure && mayRun(room)
  const reports = useReports(room?.id, runs)
  useEffect(() => {
    if ((!room || !runs) && navigation.canGoBack()) navigation.goBack()
  }, [room, runs, navigation])
  if (!room || !runs) return <Screen>{null}</Screen>
  return (
    <Screen>
      <TopBar back={t('Room info')} title={t('Reports')} />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <T size={13} muted style={{ marginHorizontal: 20, marginTop: 8 }}>
          {t(
            'Only the room’s owner and admins see these, on the devices they had when each was sent, for about a month.'
          )}
        </T>
        {reports === null ? (
          <View style={{ alignItems: 'center', marginTop: 32 }}>
            <Spinner />
          </View>
        ) : reports.length === 0 ? (
          <EmptyState title={t('No reports.')} />
        ) : (
          reports.map((report) => <ReportCard key={report.id} room={room} report={report} />)
        )}
      </ScrollView>
    </Screen>
  )
}

function ReportCard({ room, report }: { room: Room; report: Report }) {
  const theme = useTheme()
  const target = report.target.name || t('Unnamed')
  const from = report.from.name || t('Unnamed')
  // whether this phone may mute or remove them, as the worker's members list says it
  const runs = !!room.members.get(report.target.key)?.runs
  const actions = reportActions(report, runs)
  const ids = { roomId: room.id, key: report.target.key }
  const said = snapshotLine(report.message)
  const since = editedSinceOf(report.message)
  const [showNow, setShowNow] = useState(false)
  const deleteMessage = async () => {
    if (!report.message) return
    const ok = await confirm({
      title: t('Delete this message?'),
      message: t(
        'Everyone in the room sees “Message deleted” instead. Its key is thrown away, so no Capy can open it again; a copy someone saved outside Capy stays with them. This can’t be undone.'
      ),
      action: t('Delete for everyone'),
      destructive: true
    })
    if (ok) bus.send({ type: 'delete-message', roomId: room.id, messageId: report.message.id })
  }
  const mute = async () => {
    const ok = await confirm({
      title: t('Mute {name} and delete all their messages in this room for everyone?', {
        name: target
      }),
      message:
        t('This can’t be undone.') +
        '\n\n' +
        t('People who already saved a copy outside Capy keep it.'),
      action: t('Mute and delete'),
      destructive: true
    })
    if (ok) bus.send({ type: 'set-muted', ...ids, muted: true })
  }
  const remove = async () => {
    const ok = await confirm({
      title: room.name
        ? t('Remove {name} from {room}?', { name: target, room: room.name })
        : t('Remove {name} from this room?', { name: target }),
      message:
        t(
          'They’re taken out of the room and can’t come back, even with the invite. What they wrote stays.'
        ) +
        '\n\n' +
        t('You can let them back in from their card.'),
      action: t('Remove from room'),
      destructive: true
    })
    if (ok) bus.send({ type: 'set-banned', ...ids, banned: true })
  }
  const dismiss = () => bus.send({ type: 'dismiss-report', roomId: room.id, id: report.id })
  const state = report.target.banned
    ? t('Removed from this room')
    : report.target.muted
      ? t('Muted|chat')
      : ''
  return (
    <Group style={{ marginTop: 16 }}>
      <View
        style={{
          paddingVertical: 14,
          paddingHorizontal: theme.android ? 20 : 16,
          gap: 6,
          backgroundColor: theme.ios ? theme.surface : 'transparent'
        }}
      >
        <T weight={600}>
          {report.message
            ? t('{from} reported a message by {name}', { from, name: target })
            : t('{from} reported {name}', { from, name: target })}
        </T>
        <T size={13} muted>
          {[t(reasonLabel(report.reason)), sinceOf(report.at), state].filter(Boolean).join(' · ')}
        </T>
        {report.note ? <T size={14}>{'“' + report.note + '”'}</T> : null}
        {report.message && said ? (
          <T size={12.5} muted style={{ marginTop: 4 }}>
            {t(said)}
          </T>
        ) : null}
        {report.message ? (
          <View
            style={{
              marginTop: 4,
              paddingVertical: 8,
              paddingHorizontal: 12,
              borderRadius: theme.android ? 12 : 10,
              borderStartWidth: 3,
              borderStartColor: theme.accentBorder,
              backgroundColor: theme.surface2
            }}
          >
            <T size={14} muted={!report.message.text} numberOfLines={6}>
              {report.message.deleted
                ? t('Message deleted')
                : report.message.text || t('This phone doesn’t have this message.')}
            </T>
          </View>
        ) : null}
        {since ? (
          // edited after the report (1.0.21): the report keeps its text; a tap shows what it says now
          <Pressable
            accessibilityRole='button'
            accessibilityState={{ expanded: showNow }}
            accessibilityHint={t(
              'The message was edited after this report. The report keeps the text as it was.'
            )}
            onPress={() => setShowNow((on) => !on)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 }}
          >
            <Icon name='pencil' size={14} color={theme.warning} />
            <T size={13} weight={600} color={theme.warning}>
              {t('Edited since')}
            </T>
            <Icon
              name={showNow ? 'chev-d' : I18nManager.isRTL ? 'chev-l' : 'chev-r'}
              size={14}
              color={theme.warning}
            />
          </Pressable>
        ) : null}
        {since && showNow ? (
          <View style={{ gap: 4 }}>
            <T size={12.5} muted>
              {t('The message was edited after this report. The report keeps the text as it was.')}
            </T>
            {since.now ? (
              <View
                style={{
                  paddingVertical: 8,
                  paddingHorizontal: 12,
                  borderRadius: theme.android ? 12 : 10,
                  borderStartWidth: 3,
                  borderStartColor: theme.border,
                  backgroundColor: theme.surface2
                }}
              >
                <T size={14} numberOfLines={6}>
                  {since.now}
                </T>
              </View>
            ) : null}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          {actions.includes('delete') ? (
            <Button small kind='danger' label={t('Delete for everyone')} onPress={deleteMessage} />
          ) : null}
          {actions.includes('mute') ? (
            <Button small kind='ghost' label={t('Mute|chat')} onPress={mute} />
          ) : null}
          {actions.includes('remove') ? (
            <Button small kind='ghost' label={t('Remove from room')} onPress={remove} />
          ) : null}
          <Button small kind='quiet' label={t('Dismiss')} onPress={dismiss} />
        </View>
      </View>
    </Group>
  )
}
