// Help & feedback (9.7), the desktop's views/settings/feedback.js: write to the Capy team
// (feedback, or a bug report), "Your reports" with each one's state, and the error log of this
// phone with whether its reports go on their own. Reports go peer to peer to the team's inbox,
// sealed; the page that writes them is Report.tsx.
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { Button, CapySays, Cell, Chip, Group, GroupHeader, Icon, T } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { useFeedback } from './feedback'
import { clear, useErrors } from './errors'
import { SwitchCell } from './Notifications'
import { Note, Page } from './parts/Page'
import { ago } from './parts/ago'

const KIND = {
  feedback: () => t('Feedback'),
  bug: () => t('Bug report'),
  error: () => t('Error report')
}
const ICON = { feedback: 'rooms', bug: 'warn', error: 'info' }

export default function Help() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const status = useFeedback()
  const errors = useErrors()
  const count = errors.length
  const write = (kind: string) => () => navigation.navigate('settings.Report', { kind })

  return (
    <Page title={t('Help & feedback')}>
      <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 20, marginTop: 4 }}>
        <Chip label={t('Peer to peer')} />
        <Chip label={t('Sealed for the team')} kind='accent' />
      </View>
      <Note style={{ marginTop: 10 }} size={14}>
        {t(
          'Tell the Capy team what you think or what went wrong. Only the team can read it, and nothing is sent without you.'
        )}
      </Note>
      {status.ready ? null : (
        <CapySays style={{ marginTop: 12 }}>
          {t('This build of Capy has no inbox for reports yet, so nothing can be sent.')}
        </CapySays>
      )}

      <GroupHeader>{t('Write to the team')}</GroupHeader>
      <Note>{t('You see exactly what is sent before it goes.')}</Note>
      <Group>
        <Cell
          icon='rooms'
          title={t('Send feedback')}
          subtitle={t('Ideas, praise, what’s missing')}
          chevron={status.ready}
          onPress={status.ready ? write('feedback') : undefined}
        />
        <Cell
          icon='warn'
          title={t('Report a bug')}
          subtitle={t('What happened, what you expected, and a screenshot if you like')}
          chevron={status.ready}
          onPress={status.ready ? write('bug') : undefined}
        />
      </Group>

      <GroupHeader>{t('Your reports')}</GroupHeader>
      <Note>{t('Sent from this device')}</Note>
      {status.reports.length === 0 ? (
        <Note style={{ marginTop: 10 }} color={theme.text4}>
          {t('Nothing sent yet.')}
        </Note>
      ) : (
        <Group>
          {status.reports.map((entry, index) => (
            <Cell
              key={index}
              icon={ICON[entry.kind]}
              title={KIND[entry.kind]()}
              subtitle={ago(entry.at) + (entry.auto ? ' · ' + t('sent automatically') : '')}
              right={
                entry.status === 'delivered' ? (
                  <Chip label={t('Delivered')} kind='ok' small />
                ) : entry.status === 'refused' ? (
                  <Chip label={t('Not accepted')} kind='warn' small />
                ) : (
                  <Chip label={t('Waiting to send')} kind='accent' small />
                )
              }
            />
          ))}
        </Group>
      )}

      <GroupHeader>{t('Error reports')}</GroupHeader>
      <Note>
        {t('Kept on this device only, without links, addresses or keys, until you send them.')}
      </Note>
      <Group>
        <View
          style={{
            paddingVertical: theme.android ? 14 : 10,
            paddingHorizontal: theme.android ? 20 : 16,
            backgroundColor: theme.ios ? theme.surface : 'transparent',
            gap: 10
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: theme.android ? 18 : 10,
                backgroundColor: theme.surface2,
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Icon name='info' color={theme.text2} />
            </View>
            <View style={{ flex: 1 }}>
              <T weight={600}>{t('Errors on this device')}</T>
              <T size={13} muted>
                {count === 0
                  ? t('Nothing went wrong lately.')
                  : count === 1
                    ? t('1 error noticed lately')
                    : t('{count} errors noticed lately', { count })}
              </T>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, paddingStart: 48 }}>
            <Button
              small
              label={t('Review')}
              disabled={count === 0 || !status.ready}
              onPress={write('error')}
            />
            <Button small kind='quiet' label={t('Clear')} disabled={count === 0} onPress={clear} />
          </View>
        </View>
        <SwitchCell
          prefKey='autoErrorReports'
          icon='send'
          title={t('Send error reports automatically')}
          subtitle={t(
            'When something goes wrong, send a report without asking. Never while a secure room is open.'
          )}
        />
      </Group>
    </Page>
  )
}
