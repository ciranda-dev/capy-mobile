// D3 · Tasks: the room's tasks as a page (the desktop's tasks panel, chat/tasks.js, 8.4). A call's
// action items land here, and anyone in the room adds, checks off, renames, assigns, dates or deletes
// one: each change is a signed record ('set-task') every member sees. Open, Mine and Done; a task
// says who has it, when it's due (red once it's past) and the call it came from, which opens that
// call's notes at its moment; a standup's blocker made a task says its check-in. The worker sorts
// them (open first, the soonest due first).
import { useMemo, useRef, useState } from 'react'
import { FlatList, Platform, Pressable, ScrollView, TextInput, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import * as bus from '../../worker/bus'
import {
  Avatar,
  Button,
  GroupHeader,
  Icon,
  IconButton,
  MenuCancel,
  MenuSeparator,
  Screen,
  Segmented,
  Sheet,
  T,
  TopBar
} from '../../ui'
import { useTheme } from '../../theme/theme'
import { fonts } from '../../theme/tokens'
import { t, lang } from '../../i18n'
import { getMe } from '../../store/me'
import { nameOf, useRoom, type Room, type Task } from '../../store/rooms'
import { clock } from '../call/lib/clock'
import { Check } from './NewRoomScreen'
import { SheetItem } from './parts/SheetItem'
import { sayError } from './actions'
import { useRoomId } from './parts/roomParam'

type Filter = 'open' | 'mine' | 'done'
const MAX_TITLE = 300

export function TasksScreen() {
  const room = useRoom(useRoomId())
  if (!room) return <Screen>{null}</Screen>
  return <Tasks room={room} />
}

function Tasks({ room }: { room: Room }) {
  const theme = useTheme()
  const [filter, setFilter] = useState<Filter>('open')
  const [draft, setDraft] = useState('')
  // the field to add one shows from + (the design's bar) and stays while something is typed
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Task | null>(null)
  const input = useRef<TextInput>(null)
  const me = getMe()
  bus.useWorker('error', (message) => {
    if (message.request === 'set-task' && message.roomId === room.id) {
      sayError("Couldn't change the task. Try again.")
    }
  })
  const all = room.tasks.filter((task) => task && typeof task === 'object')
  const open = all.filter((task) => !task.done)
  const shown = useMemo(() => {
    if (filter === 'done') return all.filter((task) => task.done)
    if (filter === 'mine') return open.filter((task) => task.owner === me?.key)
    return open
  }, [all, open, filter, me?.key])
  // A standup's blocker made a task before the call (11.5): its own group under the others
  const fromCheckin = (task: Task) =>
    !task.callId && /@\d{4}-\d{2}-\d{2}$/.test(task.meetingId || '')
  const main = shown.filter((task) => !fromCheckin(task))
  const blockers = shown.filter(fromCheckin)
  const add = () => {
    const title = draft.trim()
    if (!title) return
    // Added by me, for me until someone says otherwise
    bus.send({ type: 'set-task', roomId: room.id, task: { title, owner: me?.key || '' } })
    setDraft('')
  }
  const toggle = (task: Task) =>
    bus.send({ type: 'set-task', roomId: room.id, task: { id: task.id, done: !task.done } })
  const subtitle = [
    room.name,
    open.length === 1 ? t('1 open') : t('{count} open', { count: open.length })
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Screen>
      <TopBar
        back={t('Room info')}
        title={t('Tasks')}
        subtitle={subtitle}
        actions={
          <IconButton
            name='plus'
            label={t('New task')}
            variant='accent'
            onPress={() => {
              if (filter === 'done') setFilter('open')
              setAdding(true)
              setTimeout(() => input.current?.focus(), 50)
            }}
          />
        }
      />
      <Segmented
        value={filter}
        onChange={(value) => setFilter(value as Filter)}
        options={[
          { value: 'open', label: t('Open') },
          { value: 'mine', label: t('Mine') },
          { value: 'done', label: t('Done|tasks') }
        ]}
      />
      <FlatList
        data={main}
        keyExtractor={(task) => task.id}
        keyboardShouldPersistTaps='handled'
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }}
        ListHeaderComponent={
          filter === 'done' || !adding ? null : (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 10,
                borderBottomWidth: 1,
                borderColor: theme.border,
                marginTop: 8
              }}
            >
              <Icon name='plus' size={18} color={theme.text4} />
              <TextInput
                ref={input}
                value={draft}
                onChangeText={(text) => setDraft(text.slice(0, MAX_TITLE))}
                placeholder={t('Add a task…')}
                placeholderTextColor={theme.text4}
                accessibilityLabel={t('New task')}
                returnKeyType='done'
                onSubmitEditing={add}
                onBlur={() => !draft.trim() && setAdding(false)}
                blurOnSubmit={false}
                selectionColor={theme.accent}
                style={{
                  flex: 1,
                  fontFamily: fonts[400],
                  fontSize: 15,
                  color: theme.text,
                  paddingVertical: 4
                }}
              />
              {draft.trim() ? <Button small kind='primary' label={t('Add')} onPress={add} /> : null}
            </View>
          )
        }
        renderItem={({ item }) => (
          <TaskRow room={room} task={item} onToggle={toggle} onOpen={setEditing} />
        )}
        ListEmptyComponent={
          blockers.length ? null : (
            <T size={14} muted align='center' style={{ marginTop: 32 }}>
              {filter === 'mine'
                ? t('Nothing is yours here. Tasks assigned to you show up in this list.')
                : filter === 'done'
                  ? t('Nothing done yet.')
                  : t('No tasks yet. Write a call’s minutes, or add one above.')}
            </T>
          )
        }
        ListFooterComponent={
          <View>
            {blockers.length ? (
              <>
                <View style={{ marginHorizontal: -20 }}>
                  <GroupHeader>{t('From the daily check-in')}</GroupHeader>
                </View>
                {blockers.map((task) => (
                  <TaskRow
                    key={task.id}
                    room={room}
                    task={task}
                    onToggle={toggle}
                    onOpen={setEditing}
                  />
                ))}
              </>
            ) : null}
            <T size={12} muted style={{ marginTop: 14 }}>
              {t('A call’s action items land here. Everyone in the room sees changes.')}
            </T>
          </View>
        }
      />
      <TaskSheet room={room} task={editing} onClose={() => setEditing(null)} />
    </Screen>
  )
}

function TaskRow({
  room,
  task,
  onToggle,
  onOpen
}: {
  room: Room
  task: Task
  onToggle: (task: Task) => void
  onOpen: (task: Task) => void
}) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const title = String(task.title || '')
  const owner = ownerOf(room, task)
  const due = dueOf(task)
  const from = fromOf(task)
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderColor: theme.border
      }}
    >
      <Pressable
        accessibilityRole='checkbox'
        accessibilityState={{ checked: !!task.done }}
        accessibilityLabel={
          task.done
            ? t('Mark as not done: {task}', { task: title })
            : t('Mark as done: {task}', { task: title })
        }
        hitSlop={12}
        onPress={() => onToggle(task)}
        style={{ paddingTop: 1 }}
      >
        <Check on={!!task.done} />
      </Pressable>
      <Pressable
        accessibilityRole='button'
        accessibilityHint={t('More for this task')}
        onPress={() => onOpen(task)}
        style={({ pressed }) => ({
          flex: 1,
          minWidth: 0,
          borderRadius: 8,
          backgroundColor: pressed ? theme.rowPressed : 'transparent'
        })}
      >
        <T
          size={15}
          color={task.done ? theme.text4 : theme.text}
          style={task.done ? { textDecorationLine: 'line-through' } : undefined}
        >
          {title}
        </T>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 4,
            marginTop: 2
          }}
        >
          {owner ? (
            <>
              {owner.member ? (
                <Avatar
                  name={owner.member.name || owner.member.tag}
                  look={owner.member.look ?? 0}
                  photo={owner.member.photo}
                  size={18}
                />
              ) : null}
              <T size={12.5} muted>
                {owner.name}
              </T>
            </>
          ) : (
            <T size={12.5} muted>
              {t('Nobody')}
            </T>
          )}
          {due ? (
            <T size={12.5} color={due.late ? theme.danger : theme.text3}>
              {' · ' + due.label}
            </T>
          ) : null}
          {from ? (
            <Pressable
              disabled={!task.callId}
              accessibilityRole='link'
              onPress={() =>
                navigation.navigate(
                  'call.Notes',
                  task.momentMs
                    ? {
                        roomId: room.id,
                        callId: task.callId,
                        tab: 'transcript',
                        at: task.momentMs,
                        mark: task.id
                      }
                    : { roomId: room.id, callId: task.callId, tab: 'minutes' }
                )
              }
            >
              <T size={12.5} color={task.callId ? theme.accent : theme.text3}>
                {' · ' + from}
              </T>
            </Pressable>
          ) : null}
        </View>
      </Pressable>
    </View>
  )
}

// Who it's for: you, a member, a name said in the call (not someone in the room), or nobody
function ownerOf(room: Room, task: Task) {
  const owner = typeof task.owner === 'string' ? task.owner : ''
  if (!owner) return null
  const me = getMe()
  const member = room.members.get(owner)
  if (me && owner === me.key) return { name: t('You'), member: member || null }
  if (member) return { name: nameOf(room, owner), member }
  return { name: owner.slice(0, 200), member: null }
}

// When it's due: the day, "· overdue" once it's past and not done; the words said in the call
function dueOf(task: Task) {
  const dueAt = Number(task.dueAt) || 0
  const due = typeof task.due === 'string' ? task.due : ''
  if (!dueAt && !due) return null
  const label = dueAt ? shortDay(dueAt) : due
  const late = !task.done && dueAt > 0 && dueAt < Date.now()
  return { label: late ? t('{day} · overdue', { day: label }) : label, late }
}

// The call it came from (and its moment), or the check-in a blocker came from
function fromOf(task: Task) {
  const callId = typeof task.callId === 'string' ? task.callId : ''
  const meetingId = typeof task.meetingId === 'string' ? task.meetingId : ''
  if (!callId && /@\d{4}-\d{2}-\d{2}$/.test(meetingId)) {
    const [y, m, d] = meetingId.slice(-10).split('-').map(Number)
    const day = new Date(y, m - 1, d).toLocaleDateString(lang, { month: 'short', day: 'numeric' })
    return t('From the {day} check-in', { day })
  }
  if (!callId) return ''
  const day = new Date(Number(callId.slice(0, 15))).toLocaleDateString(lang, {
    month: 'short',
    day: 'numeric'
  })
  const marked = Number.isFinite(task.momentMs) && (task.momentMs as number) >= 0
  return marked
    ? t('From the {day} call, at {time}', { day, time: clock(task.momentMs) })
    : t('From the {day} call', { day })
}

export function shortDay(ms: number) {
  if (!Number.isFinite(ms)) return ''
  return new Date(ms).toLocaleDateString(lang, { weekday: 'short', month: 'short', day: 'numeric' })
}

// A task's menu (the desktop's ⋯ for a task): rename, assign, the due day, delete
function TaskSheet({
  room,
  task,
  onClose
}: {
  room: Room
  task: Task | null
  onClose: () => void
}) {
  const theme = useTheme()
  const [mode, setMode] = useState<'menu' | 'rename' | 'assign' | 'due'>('menu')
  const [title, setTitle] = useState('')
  const [day, setDay] = useState(new Date())
  const change = (fields: Record<string, unknown>) => {
    if (!task) return
    bus.send({ type: 'set-task', roomId: room.id, task: { id: task.id, ...fields } })
  }
  const close = () => {
    setMode('menu')
    onClose()
  }
  const setDue = (date: Date) => {
    const end = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999)
    change({ due: shortDay(end.getTime()), dueAt: end.getTime() })
  }
  const pickDay = () => {
    const start = task?.dueAt ? new Date(task.dueAt) : new Date()
    if (Platform.OS === 'android') {
      close()
      DateTimePickerAndroid.open({
        value: start,
        mode: 'date',
        onChange: (event, date) => {
          if (event.type === 'set' && date) setDue(date)
        }
      })
      return
    }
    setDay(start)
    setMode('due')
  }
  const people = [...room.members.values()]
    .filter((member) => !member.left)
    .sort(
      (a, b) =>
        Number(!!b.me) - Number(!!a.me) || String(a.name || '').localeCompare(String(b.name || ''))
    )
  return (
    <Sheet visible={!!task} onClose={close} scroll={mode === 'assign'}>
      {task && mode === 'menu' ? (
        <View>
          <T weight={700} numberOfLines={2} style={{ paddingHorizontal: 4, paddingBottom: 6 }}>
            {task.title}
          </T>
          <SheetItem
            icon='pencil'
            title={t('Rename')}
            onPress={() => {
              setTitle(String(task.title || ''))
              setMode('rename')
            }}
          />
          <SheetItem icon='user' title={t('Assign…')} onPress={() => setMode('assign')} />
          <SheetItem
            icon='cal'
            title={task.dueAt || task.due ? t('Change the due day') : t('Set a due day')}
            onPress={pickDay}
          />
          {task.dueAt || task.due ? (
            <SheetItem
              icon='x'
              title={t('No day')}
              onPress={() => {
                change({ due: '', dueAt: 0 })
                close()
              }}
            />
          ) : null}
          <MenuSeparator />
          <SheetItem
            icon='trash'
            danger
            title={t('Delete task')}
            onPress={() => {
              change({ deleted: true })
              close()
            }}
          />
          <MenuCancel onPress={close} />
        </View>
      ) : null}
      {task && mode === 'rename' ? (
        <View style={{ gap: 12, paddingBottom: 8 }}>
          <TextInput
            value={title}
            onChangeText={(text) => setTitle(text.slice(0, MAX_TITLE))}
            autoFocus
            accessibilityLabel={t('Task')}
            returnKeyType='done'
            onSubmitEditing={() => {
              const next = title.trim()
              if (next && next !== task.title) change({ title: next })
              close()
            }}
            selectionColor={theme.accent}
            style={{
              fontFamily: fonts[400],
              fontSize: 16,
              color: theme.text,
              minHeight: 50,
              paddingHorizontal: 16,
              borderRadius: theme.android ? 8 : 14,
              borderWidth: 1,
              borderColor: theme.accent,
              backgroundColor: theme.surface
            }}
          />
          <Button
            kind='primary'
            label={t('Save')}
            onPress={() => {
              const next = title.trim()
              if (next && next !== task.title) change({ title: next })
              close()
            }}
          />
        </View>
      ) : null}
      {task && mode === 'assign' ? (
        <ScrollView>
          {people.map((person) => (
            <Pressable
              key={person.key}
              accessibilityRole='button'
              onPress={() => {
                change({ owner: person.key })
                close()
              }}
              accessibilityState={{ selected: task.owner === person.key }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 52,
                paddingHorizontal: 12,
                borderRadius: theme.android ? 16 : 12,
                backgroundColor: pressed
                  ? theme.rowPressed
                  : task.owner === person.key
                    ? theme.surfaceSelected
                    : 'transparent'
              })}
            >
              <Avatar
                name={person.name || person.tag}
                look={person.look ?? 0}
                photo={person.photo}
                size={34}
              />
              <T weight={600} style={{ flex: 1 }}>
                {person.me
                  ? t('{name} (you)', { name: person.name || t('You') })
                  : person.name || t('Unnamed')}
              </T>
              {task.owner === person.key ? (
                <Icon name='check' size={18} color={theme.accent} />
              ) : null}
            </Pressable>
          ))}
          <SheetItem
            title={t('Nobody')}
            onPress={() => {
              change({ owner: '' })
              close()
            }}
          />
          <MenuCancel onPress={close} />
        </ScrollView>
      ) : null}
      {task && mode === 'due' ? (
        <View style={{ gap: 8, paddingBottom: 8 }}>
          <DateTimePicker
            value={day}
            mode='date'
            display='inline'
            themeVariant={theme.isDark ? 'dark' : 'light'}
            accentColor={theme.accent}
            onChange={(_event, date) => date && setDay(date)}
          />
          <Button
            kind='primary'
            label={t('Save')}
            onPress={() => {
              setDue(day)
              close()
            }}
          />
        </View>
      ) : null}
    </Sheet>
  )
}
