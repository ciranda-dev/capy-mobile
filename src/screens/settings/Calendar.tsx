import { useCallback, useState } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import * as DocumentPicker from 'expo-document-picker'
import { File } from 'expo-file-system'
import { Button, Cell, Group, GroupHeader, confirm } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { opened, PickError } from '../../lib/picking'
import { named } from '../chat/lib/files'
import { myZone } from '../meetings/time'
import { askCalendars, importCalendar, removeCalendar, useCalendars } from '../../store/calendars'
import { lastImported, type Calendar as Imported } from './calendarRules'
import { Note, Page } from './parts/Page'
import { ago } from './parts/ago'

const reasonOf = (err: any) => t(typeof err?.message === 'string' ? err.message : '')

function lineOf({ events, partial, at }: Imported) {
  const when = ago(at)
  const parts = [
    events === 1
      ? t('1 event · Imported {when}', { when })
      : t('{count} events · Imported {when}', { count: events, when })
  ]
  if (partial === 1) parts.push(t('1 repeating event read at its first time only'))
  if (partial > 1) {
    parts.push(t('{count} repeating events read at their first time only', { count: partial }))
  }
  return parts.join(' · ')
}

export default function Calendar() {
  const theme = useTheme()
  const list = useCalendars()
  const [importing, setImporting] = useState(false)
  const [said, setSaid] = useState<{ text: string; error: boolean } | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)

  useFocusEffect(
    useCallback(() => {
      askCalendars()
    }, [])
  )

  async function pick() {
    if (importing) return
    setSaid(null)
    let uri = ''
    try {
      const result = await opened(
        'calendar',
        () =>
          DocumentPicker.getDocumentAsync({
            type: 'text/calendar',
            multiple: false,
            copyToCacheDirectory: true
          }),
        () => t('Capy couldn’t open your files. Try again.')
      )
      const asset = result && !result.canceled ? result.assets?.[0] : null
      if (!asset) return
      uri = asset.uri
      setImporting(true)
      const file = named({ uri, name: asset.name, size: asset.size ?? 0, type: 'text/calendar' })
      try {
        const calendar = await importCalendar(file.path, myZone())
        if (calendar?.replaced) {
          setSaid({
            text: t('{name} imported again: this copy replaces the older one.', {
              name: calendar.name
            }),
            error: false
          })
        }
      } finally {
        file.done()
      }
    } catch (err) {
      setSaid({ text: err instanceof PickError ? err.message : reasonOf(err), error: true })
    } finally {
      setImporting(false)
      if (uri) {
        try {
          new File(uri).delete()
        } catch {}
      }
    }
  }

  async function remove(calendar: Imported) {
    const sure = await confirm({
      title: t('Remove {name}?', { name: calendar.name }),
      message: t(
        'Capy forgets its busy times on this device. Your calendar app keeps everything, and you can import the file again.'
      ),
      action: t('Remove calendar'),
      destructive: true
    })
    if (!sure) return
    setRemoving(calendar.id)
    setSaid(null)
    try {
      await removeCalendar(calendar.id)
    } catch (err) {
      setSaid({
        text: t('Couldn’t remove the calendar: {reason}', { reason: reasonOf(err) }),
        error: true
      })
    } finally {
      setRemoving(null)
    }
  }

  const newest = lastImported(list)
  return (
    <Page title={t('Calendar')}>
      <Note style={{ marginTop: 8 }}>
        {t(
          'Answer a “find a time” proposal from your own calendar. Capy reads your busy times on this device and sends the room only your Yes, If needed or No.'
        )}
      </Note>

      <GroupHeader>{t('Add a calendar')}</GroupHeader>
      <Group>
        <Cell
          icon='upload'
          title={importing ? t('Importing…') : t('Import .ics file')}
          subtitle={t('An export from Google Calendar, Apple Calendar or Outlook.')}
          onPress={importing ? undefined : pick}
        />
      </Group>
      {said ? (
        <Note style={{ marginTop: 8 }} color={said.error ? theme.danger : undefined}>
          {said.text}
        </Note>
      ) : null}

      <GroupHeader>{t('Your calendars')}</GroupHeader>
      {list.calendars.length > 0 ? (
        <>
          <Group>
            {list.calendars.map((calendar) => (
              <Cell
                key={calendar.id}
                icon='cal'
                title={calendar.name}
                subtitle={lineOf(calendar)}
                right={
                  <Button
                    small
                    kind='quiet'
                    label={t('Remove')}
                    disabled={removing !== null}
                    busy={removing === calendar.id}
                    onPress={() => remove(calendar)}
                  />
                }
              />
            ))}
          </Group>
          {newest !== null ? (
            <Note style={{ marginTop: 8 }} size={12.5}>
              {t(
                'Last imported {when}. A file is a copy: import it again when your calendar changes.',
                { when: ago(newest) }
              )}
            </Note>
          ) : null}
        </>
      ) : (
        <>
          <Note color={list.locked ? theme.danger : undefined}>
            {list.locked
              ? t('Your calendars couldn’t be opened on this device. Import them again.')
              : t('Nothing imported yet, so you answer each proposed time yourself.')}
          </Note>
          <Note style={{ marginTop: 8 }} size={12.5}>
            {t(
              'To get the file: in Google Calendar, Settings → Import & export → Export. In Apple Calendar, File → Export. In Outlook, File → Save Calendar.'
            )}
          </Note>
        </>
      )}

      <GroupHeader>{t('What stays here, what goes to the room')}</GroupHeader>
      <Group>
        <Cell
          icon='lock'
          title={t('Kept on this device')}
          subtitle={t('Only the times you’re busy, encrypted. No titles, no people, no places.')}
        />
        <Cell
          icon='people'
          title={t('Sent to the room')}
          subtitle={t('Your Yes, If needed or No for each proposed time. Nothing else.')}
        />
      </Group>
      <Note style={{ marginTop: 8 }} size={12.5}>
        {t(
          'Busy means No. Tentative, or an event marked free, means If needed. Nothing at that time means Yes.'
        )}
      </Note>
    </Page>
  )
}
