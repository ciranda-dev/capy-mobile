// Taking a meeting to another calendar (the desktop's calendarEntries in schedule/detail.js): the
// .ics of every occurrence or only this one of a repeating meeting, or of the one meeting, through
// the share sheet, and its details copied as text. Says how it went in a line the caller shows.
import { t } from '../../../i18n'
import type { Item, Meeting } from '../sane'
import { repeats } from '../state'
import { afterSheet, copyDetails, shareIcs } from '../actions'
import { ChoiceSheet, type Choice } from './Choices'

export function CalendarSheet({
  item,
  meeting,
  visible,
  onClose,
  onNote
}: {
  item: Item
  meeting: Meeting | null
  visible: boolean
  onClose: () => void
  onNote: (note: { text: string; kind?: 'ok' | 'warn' }) => void
}) {
  const repeating = !!meeting && repeats(meeting)
  const choices: Choice[] = [
    ...(repeating
      ? [
          { value: 'all', label: t('Every one (.ics)') },
          { value: 'one', label: t('Only this one (.ics)') }
        ]
      : [{ value: 'all', label: t('Share .ics') }]),
    { value: 'copy', label: t('Copy details') }
  ]
  const pick = async (value: string) => {
    onClose()
    await afterSheet() // iOS presents the share sheet only once the bottom sheet is gone
    if (value === 'copy') {
      try {
        await copyDetails(item, meeting)
        onNote({ text: t('Meeting details copied'), kind: 'ok' })
      } catch {
        onNote({ text: t("Couldn't copy the details"), kind: 'warn' })
      }
      return
    }
    try {
      await shareIcs(item, value === 'one' ? item.occurrence : null)
    } catch (err: any) {
      console.warn('ics:', err?.message)
      onNote({ text: t("Couldn't make the calendar file"), kind: 'warn' })
    }
  }
  return (
    <ChoiceSheet
      visible={visible}
      title={t('Add to calendar')}
      choices={choices}
      onPick={pick}
      onClose={onClose}
    />
  )
}
