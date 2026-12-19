import { useMemo, type Dispatch, type SetStateAction } from 'react'
import { Avatar } from '../../../ui'
import { t } from '../../../i18n'
import { lengthName, plusDays, shortDate, weekdayOfDate, zoneName, zones } from '../time'
import { LENGTHS, minutesOf, zoneOr, type AgendaItem, type FormState } from '../editor-state'
import { cancelMeeting } from '../actions'
import type { Member, listedRooms } from '../state'
import type { Item } from '../sane'
import type { Slot } from '../../../lib/proposals'
import { ChoiceSheet, type Choice } from './Choices'
import { WhenSheet, type WhenMode } from './WhenPicker'
import { ItemSheet } from './ItemSheet'

export type Picking =
  | null
  | 'room'
  | 'length'
  | 'zone'
  | 'repeat'
  | 'ends'
  | { when: WhenMode | 'until' }
  | { slot: number; mode: WhenMode }

export function ScheduleSheets({
  state,
  setState,
  set,
  setDate,
  setError,
  picking,
  setPicking,
  rooms,
  repeatChoices,
  cancelling,
  setCancelling,
  item,
  close,
  slots,
  setSlots,
  editingItem,
  setEditingItem,
  members,
  ownerName
}: {
  state: FormState
  setState: Dispatch<SetStateAction<FormState>>
  set: (change: Partial<FormState>) => void
  setDate: (date: string) => void
  setError: (error: string) => void
  picking: Picking
  setPicking: (picking: Picking) => void
  rooms: ReturnType<typeof listedRooms>
  repeatChoices: Choice[]
  cancelling: boolean
  setCancelling: (cancelling: boolean) => void
  item: Item | null
  close: () => void
  slots: Slot[]
  setSlots: Dispatch<SetStateAction<Slot[]>>
  editingItem: number | null
  setEditingItem: (index: number | null) => void
  members: Member[]
  ownerName: (key: string | null) => string
}) {
  const lengths = [...new Set([...LENGTHS, state.minutes])].sort((a, b) => a - b)
  const zoneChoices = useMemo<Choice[]>(
    () => zones().map((tz) => ({ value: tz, label: zoneName(tz) })),
    []
  )
  const ownerChoices: Choice[] = [
    { value: '', label: t('Anyone') },
    ...members.slice(0, 500).map((member) => ({
      value: member.key,
      label: member.me ? t('You') : member.name || '#' + (member.tag || member.key.slice(0, 4)),
      left: (
        <Avatar
          name={member.name || member.tag}
          look={member.look ?? 0}
          photo={member.photo ?? null}
          size={28}
        />
      )
    }))
  ]
  const setItem = (index: number, change: Partial<AgendaItem>) =>
    setState((now) => ({
      ...now,
      agendaTouched: true,
      agenda: now.agenda.map((entry, i) => (i === index ? { ...entry, ...change } : entry))
    }))

  return (
    <>
      <ChoiceSheet
        visible={picking === 'room'}
        title={t('Room')}
        value={state.roomId}
        choices={rooms.map((room) => ({ value: room.id, label: room.name || t('a room') }))}
        onPick={(roomId) => {
          setPicking(null)
          set({ roomId })
        }}
        onClose={() => setPicking(null)}
      />
      <ChoiceSheet
        visible={picking === 'length'}
        title={t('Length')}
        value={String(state.minutes)}
        choices={lengths.map((n) => ({ value: String(n), label: lengthName(n) }))}
        onPick={(value) => {
          setPicking(null)
          set({ minutes: minutesOf(value, state.minutes) })
        }}
        onClose={() => setPicking(null)}
      />
      <ChoiceSheet
        visible={picking === 'zone'}
        title={t('Time zone')}
        value={state.tz}
        search
        choices={zoneChoices}
        onPick={(tz) => {
          setPicking(null)
          set({ tz: zoneOr(tz, state.tz) })
        }}
        onClose={() => setPicking(null)}
      />
      <ChoiceSheet
        visible={picking === 'repeat'}
        title={t('Repeats')}
        value={state.freq}
        choices={repeatChoices}
        onPick={(freq) => {
          setPicking(null)
          setState((now) => ({
            ...now,
            freq,
            days:
              (freq === 'weekly' || freq === 'biweekly') && now.days.length === 0
                ? [weekdayOfDate(now.date)]
                : now.days
          }))
        }}
        onClose={() => setPicking(null)}
      />
      <ChoiceSheet
        visible={picking === 'ends'}
        title={t('Ends')}
        value={state.until ? 'on' : 'never'}
        choices={[
          { value: 'never', label: t('Never ends') },
          { value: 'on', label: t('Ends on a date') }
        ]}
        onPick={(value) => {
          setPicking(null)
          set({ until: value === 'on' ? state.until || plusDays(state.date, 28) : null })
        }}
        onClose={() => setPicking(null)}
      />
      <ChoiceSheet
        visible={cancelling}
        title={t('Cancel meeting')}
        choices={
          item
            ? [
                {
                  value: 'one',
                  label: t('Cancel {date} only', { date: shortDate(item.occurrence) }),
                  danger: true
                },
                { value: 'all', label: t('Cancel every one'), danger: true }
              ]
            : []
        }
        onPick={(value) => {
          setCancelling(false)
          if (!item) return
          cancelMeeting(item, { only: value === 'one' })
            .then(close)
            .catch((err) =>
              setError(t("Couldn't cancel the meeting") + ': ' + t(err?.message || ''))
            )
        }}
        onClose={() => setCancelling(false)}
      />
      {typeof picking === 'object' && picking && 'when' in picking ? (
        <WhenSheet
          visible
          mode={picking.when === 'until' ? 'date' : picking.when}
          value={
            picking.when === 'until'
              ? state.until || plusDays(state.date, 28)
              : picking.when === 'date'
                ? state.date
                : state.time
          }
          minimum={picking.when === 'until' ? state.date : undefined}
          onPick={(value) =>
            picking.when === 'until'
              ? set({ until: value })
              : picking.when === 'date'
                ? setDate(value)
                : set({ time: value })
          }
          onClose={() => setPicking(null)}
        />
      ) : null}
      {typeof picking === 'object' && picking && 'slot' in picking ? (
        <WhenSheet
          visible
          mode={picking.mode}
          value={picking.mode === 'date' ? slots[picking.slot].date : slots[picking.slot].time}
          onPick={(value) =>
            setSlots((now) =>
              now.map((one, i) => (i === picking.slot ? { ...one, [picking.mode]: value } : one))
            )
          }
          onClose={() => setPicking(null)}
        />
      ) : null}
      <ItemSheet
        index={editingItem}
        entry={editingItem !== null ? (state.agenda[editingItem] ?? null) : null}
        count={state.agenda.length}
        ownerName={ownerName}
        ownerChoices={ownerChoices}
        onChange={(change) => editingItem !== null && setItem(editingItem, change)}
        onMove={(to) => {
          if (editingItem === null) return
          setState((now) => {
            const agenda = [...now.agenda]
            const [entry] = agenda.splice(editingItem, 1)
            agenda.splice(to, 0, entry)
            return { ...now, agenda, agendaTouched: true }
          })
          setEditingItem(to)
        }}
        onRemove={() => {
          if (editingItem === null) return
          setState((now) => ({
            ...now,
            agendaTouched: true,
            agenda: now.agenda.filter((_, i) => i !== editingItem)
          }))
          setEditingItem(null)
        }}
        onClose={() => setEditingItem(null)}
      />
    </>
  )
}
