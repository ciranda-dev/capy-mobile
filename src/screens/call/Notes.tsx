// D2: a call's notes (desktop renderer/js/views/notes.js): the minutes (yours, written on this phone
// after the call when it has a notes model, src/ai/after-call.ts, first; else the room's, with whose
// they are), what this phone prepares (parts/PhoneNotes.tsx: its rows, "Write the notes now", the
// suggestions to add, the chapters), the transcript labelled by speaker with the decisions and tasks marked at their moments, the
// meeting's insights, the call's tasks to check off, and, when the call has them, the shared notes
// and the polls (S9). Export (the share sheet): copy the minutes or the transcript, save the
// transcript as a .txt, copy the notes. Since 1.0.21 the room's shared minutes can be approved:
// when this phone's own minutes say something else than the room's, a switch picks Yours or The
// room's, and only under the room's text does the Approval card show (parts/ApprovalCard.tsx).
// Route: call.Notes { roomId, callId, tab?, at?, mark? }.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Pressable, ScrollView, Share, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { File, Paths } from 'expo-file-system'
import { useTheme } from '../../theme/theme'
import { aiNoticeText, Avatar, CapySays, Icon, Screen, Segmented, T, TopBar } from '../../ui'
import { t, lang, capital } from '../../i18n'
import * as bus from '../../worker/bus'
import { useMe } from '../../store/me'
import { useRoom, getRoom } from '../../store/rooms'
import { dayLabel, sameDay, timeOf } from '../../store/format'
import { useAi } from '../../ai'
import { minutesShown } from '../../ai/after-plan'
import {
  ChaptersSection,
  FoundSection,
  PreparedCard,
  WriteNow,
  useMyMinutes
} from './parts/PhoneNotes'
import { who } from './state/calls'
import { StepsCard } from './cards/StepsCard'
import { createNotesDoc, type NotesDoc } from './state/sharedNotes'
import { createSignal } from './state/store'
import { cleanResult } from './state/polls'
import { clock, lengthOf } from './lib/clock'
import { isObject, listOf, numberOf, textOf } from './lib/safe'
import { ActionSheet, type Action } from './parts/ActionSheet'
import { Stamp } from './panel/TranscriptTab'
import { SpeakingView } from './panel/Speaking'
import { ResultCard } from './panel/PollsTab'
import { NotesEditor } from './panel/NotesTab'
import { toast } from './state/toast'
import { ApprovalCard } from './parts/ApprovalCard'
import { sourcesOf } from '../../lib/approvals'

// a signal that never changes, for a call with no shared notes (a hook is called either way)
const quiet = createSignal()

type Tab = 'minutes' | 'transcript' | 'insights' | 'tasks' | 'notes' | 'polls'
type Params = {
  roomId?: string
  callId?: string
  tab?: string
  at?: string | number
  mark?: string
}

export function Notes({ route }: { route: { params?: Params } }) {
  const theme = useTheme()
  const { me } = useMe()
  const roomId = String(route.params?.roomId || '')
  const callId = String(route.params?.callId || '')
  const room = useRoom(roomId)
  const asked =
    route.params?.tab === 'decisions' ? 'minutes' : (route.params?.tab as Tab | undefined)
  const [tab, setTab] = useState<Tab>(
    asked && ['minutes', 'transcript', 'insights', 'tasks', 'polls', 'notes'].includes(asked)
      ? asked
      : 'minutes'
  )
  const [notes, setNotes] = useState<any>(null)
  const seen = useRef<any>(null)
  const [exporting, setExporting] = useState(false)
  const [jump, setJump] = useState<number | null>(null)
  const [source, setSource] = useState<'yours' | 'room'>('yours')
  const at = jump ?? (route.params?.at !== undefined ? Number(route.params.at) : null)
  const mark = route.params?.mark ? String(route.params.mark) : null

  // The notes from the room, read again when the room's calls say there is more
  useEffect(() => {
    if (!roomId || !callId) return
    bus.send({ type: 'get-notes', roomId, callId })
    bus.send({ type: 'get-tasks', roomId })
    const off = bus.on((message) => {
      if (message.roomId !== roomId) return
      if (message.type === 'notes' && message.callId === callId) {
        seen.current = message
        setNotes(message)
      }
      if (message.type === 'calls') {
        const call = listOf(message.calls).find((item: any) => item?.id === callId)
        const known = seen.current
        if (
          call &&
          known &&
          (call.segments !== listOf(known.segments).length || !!call.minutes !== !!known.minutes)
        ) {
          bus.send({ type: 'get-notes', roomId, callId })
        }
      }
    })
    return () => {
      off()
    }
  }, [roomId, callId])

  // The shared notes, read-only (asked as the notes open, so the tab shows only when someone wrote)
  const shared = useMemo<NotesDoc | null>(
    () =>
      roomId && callId && !getRoom(roomId)?.secure
        ? createNotesDoc({ roomId, callId, readOnly: true })
        : null,
    [roomId, callId]
  )
  useEffect(() => () => shared?.destroy(), [shared])
  ;(shared?.signal ?? quiet).use()

  // yours, written on this phone, first; else the room's (the desktop's after-plan minutesShown)
  const mine = useMyMinutes(roomId, callId)
  const roomMinutes = isObject(notes?.minutes) && !getRoom(roomId)?.secure ? notes.minutes : null
  // 1.0.21: this phone's own minutes first, as before, unless the room's say something else and
  // the switch picks them; the room's are the ones people approve
  const sources = sourcesOf(mine?.minutes, roomMinutes)
  const theRoom = sources.both && source === 'room'
  const shown = theRoom
    ? { minutes: roomMinutes, mine: roomMinutes.by === me?.key }
    : minutesShown(mine, isObject(notes?.minutes) ? notes.minutes : null, me?.key || '')
  const minutes = isObject(shown?.minutes) ? shown.minutes : null
  const here = !!mine?.minutes && !theRoom
  // the room's text is on screen: what an Approval card is for
  const roomText = !!roomMinutes && (!here || sources.same)
  const segments = listOf(notes?.segments).filter(isObject)
  const spoken = segments.some((segment) => segment.text)
  const polls = listOf(notes?.polls).map(cleanResult).filter(Boolean) as ReturnType<
    typeof cleanResult
  >[]
  const sharedText = shared && shared.loaded() ? shared.text().trim() : ''
  const tasks = (room?.tasks || []).filter((task) => task.callId === callId)
  const tabs: { value: Tab; label: string }[] = [
    { value: 'minutes', label: t('Minutes') },
    { value: 'transcript', label: t('Transcript') },
    { value: 'insights', label: t('Insights') },
    { value: 'tasks', label: t('Tasks') }
  ]
  if (sharedText || tab === 'notes') tabs.push({ value: 'notes', label: t('Notes') })
  if (polls.length > 0 || tab === 'polls') tabs.push({ value: 'polls', label: t('Polls') })
  const title =
    textOf(minutes?.title, 300) ||
    textOf(notes?.meeting?.title, 300) ||
    (room?.name ? t('Call in {room}', { room: room.name }) : t('Call in the room'))

  const exports: Action[] = []
  if (notes) {
    if (minutes) {
      exports.push({
        label: t('Copy minutes'),
        icon: 'copy',
        run: () => copy(minutesText(roomId, { ...notes, minutes }, title))
      })
    }
    if (spoken) {
      exports.push({
        label: t('Copy transcript'),
        icon: 'copy',
        run: () => copy(transcriptText(roomId, notes, title))
      })
      exports.push({
        label: t('Save transcript…'),
        icon: 'download',
        run: () =>
          saveText(
            t('{title} transcript', { title: fileName(title) }),
            transcriptText(roomId, notes, title)
          )
      })
    }
    if (sharedText) {
      exports.push({ label: t('Copy notes'), icon: 'copy', run: () => copy(sharedText) })
    }
  }

  return (
    <Screen>
      <TopBar
        back={room?.name || t('Messages')}
        title={t('Call notes')}
        actions={
          exports.length ? (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={t('Export')}
              onPress={() => setExporting(true)}
              hitSlop={6}
              style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name='share' />
            </Pressable>
          ) : (
            <View style={{ width: 40 }} />
          )
        }
      />
      <View style={{ paddingHorizontal: 20 }}>
        <T size={10.5} mono color={theme.accent} style={{ letterSpacing: 1.05 }}>
          {notes?.meeting
            ? t('MEETING NOTES · {title}', { title: textOf(notes.meeting.title, 200) })
            : t('CALL NOTES')}
        </T>
        <T
          size={22}
          weight={800}
          style={{ marginTop: 2, letterSpacing: -0.22 }}
          accessibilityRole='header'
        >
          {title}
        </T>
        {notes ? (
          <T size={13} muted>
            {whenOf(notes)}
          </T>
        ) : null}
      </View>
      {tabs.length <= 4 ? (
        <Segmented
          style={{ marginTop: 10 }}
          value={tab}
          onChange={(value) => setTab(value as Tab)}
          options={tabs}
        />
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, marginTop: 10 }}
          contentContainerStyle={{ paddingHorizontal: 16 }}
        >
          <Segmented
            style={{ marginHorizontal: 0, minWidth: 360 }}
            value={tab}
            onChange={(value) => setTab(value as Tab)}
            options={tabs}
          />
        </ScrollView>
      )}
      {tab === 'minutes' && sources.both ? (
        <View accessibilityLabel={t('Which minutes')}>
          <Segmented
            style={{ marginTop: 8 }}
            value={source}
            onChange={(value) => setSource(value as 'yours' | 'room')}
            options={[
              { value: 'yours', label: t('Yours|minutes') },
              { value: 'room', label: t('The room’s') }
            ]}
          />
        </View>
      ) : null}
      <View style={{ flex: 1, marginTop: 12 }}>
        {!notes ? (
          <T size={14} muted style={{ paddingHorizontal: 20 }}>
            {t('Reading the notes…')}
          </T>
        ) : tab === 'minutes' ? (
          <MinutesView
            roomId={roomId}
            notes={notes}
            minutes={minutes}
            here={here}
            roomText={roomText}
            spoken={spoken}
            myKey={me?.key || ''}
            onOpenAt={(ms) => {
              setJump(ms)
              setTab('transcript')
            }}
          />
        ) : tab === 'transcript' ? (
          <TranscriptView roomId={roomId} notes={notes} at={at} mark={mark} />
        ) : tab === 'insights' ? (
          <InsightsView roomId={roomId} notes={notes} />
        ) : tab === 'tasks' ? (
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}>
            <TaskList roomId={roomId} tasks={tasks} />
          </ScrollView>
        ) : tab === 'notes' && shared ? (
          <View style={{ flex: 1, paddingHorizontal: 20 }}>
            <NotesEditor doc={shared} />
          </View>
        ) : (
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 10 }}>
            {polls.length === 0 ? (
              <T size={14} muted>
                {t('Nobody started a poll in this call.')}
              </T>
            ) : (
              polls.map((poll) =>
                poll ? <ResultCard key={poll.id} poll={poll} roomId={roomId} /> : null
              )
            )}
          </ScrollView>
        )}
      </View>
      <ActionSheet
        visible={exporting}
        onClose={() => setExporting(false)}
        title={t('Export')}
        actions={exports}
      />
    </Screen>
  )
}

// ---- Minutes

function MinutesView({
  roomId,
  notes,
  minutes,
  here,
  roomText,
  spoken,
  myKey,
  onOpenAt
}: {
  roomId: string
  notes: any
  minutes: any
  here: boolean // written on this phone
  roomText: boolean // the room's shared minutes are the ones on screen (1.0.21: approvable)
  spoken: boolean
  myKey: string
  onOpenAt: (ms: number) => void
}) {
  const theme = useTheme()
  const room = useRoom(roomId)
  const callId = notes.callId
  const llmHere = useAi().kinds.llm.downloaded.length > 0
  const marks = listOf(notes.marks).filter(isObject)
  const decisions = marks.filter((mark) => mark.kind === 'decision')
  const live = (room?.tasks || []).filter((task) => task.callId === callId)
  const insights = isObject(notes.insights) ? notes.insights : null
  const by = minutes?.by ? who(roomId, minutes.by) : null
  const mine = !!by && (by.me || minutes.by === myKey)
  const transcript = listOf(notes.segments)
    .filter((segment) => isObject(segment) && segment.text)
    .map((segment) => ({
      name: who(roomId, segment.key).name || '',
      startMs: segment.startMs,
      text: segment.text
    }))
  const section = (heading: string) => (
    <T size={16} weight={700} style={{ marginTop: 14 }} accessibilityRole='header'>
      {heading}
    </T>
  )
  // M10's steps card, from the room's records, when this phone prepares nothing of this call: the
  // minutes are in the room (whose computer wrote them and when, the record's own key and time), or
  // they aren't yet. What another device prepares is kept there and never reaches a phone
  const writtenAt = numberOf(minutes?.at)
  const steps = minutes
    ? [
        {
          name: t('Minutes'),
          state: 'done' as const,
          line:
            t('Done') +
            (writtenAt > 0
              ? ' · ' +
                (sameDay(writtenAt, Date.now())
                  ? timeOf(writtenAt)
                  : dayLabel(writtenAt) + ' ' + timeOf(writtenAt))
              : '')
        }
      ]
    : []
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28 }}>
      <PreparedCard roomId={roomId} callId={callId} />
      {minutes ? (
        <>
          <View style={{ marginTop: 12 }}>
            <StepsCard
              title={
                here && roomText
                  ? t('The room’s minutes · written on this phone')
                  : here
                    ? t('Written on this phone')
                    : !by
                      ? t('Minutes ready')
                      : mine
                        ? t('Written on your computer')
                        : t('Written on {name}’s computer', { name: by.name || '#' + by.tag })
              }
              steps={here ? [] : steps}
            />
          </View>
          {roomText && isObject(notes.minutes) ? (
            <ApprovalCard roomId={roomId} callId={callId} minutes={notes.minutes} />
          ) : null}
          {minutes.summary ? (
            <>
              {section(t('Summary'))}
              <T size={14} color={theme.text2} style={{ marginTop: 4 }}>
                {textOf(minutes.summary, 4000)}
              </T>
            </>
          ) : null}
        </>
      ) : (
        <>
          <View style={{ marginTop: 12 }}>
            <StepsCard title={t('No minutes yet')} steps={[]}>
              <T size={14} color={theme.text2}>
                {!spoken
                  ? t(
                      'Nothing in this call was transcribed. People who turn on "Transcribe my voice" in Settings → Notes & AI are in the transcript.'
                    )
                  : llmHere
                    ? t(
                        'Write them now, on this phone. If the room has no minutes of this call yet, everyone in it gets yours.'
                      )
                    : t(
                        'The transcript is here. Minutes need a notes model: download one in Settings → Notes & AI on this phone, or a computer of someone who was in the call writes them.'
                      )}
              </T>
              <WriteNow roomId={roomId} callId={callId} spoken={spoken} again={false} />
            </StepsCard>
          </View>
        </>
      )}
      <AgendaView notes={notes} minutes={minutes} />
      {decisions.length > 0 || listOf(minutes?.decisions).length > 0 ? (
        <>
          {section(t('Decisions'))}
          {decisions.length > 0
            ? decisions.map((mark, i) => (
                <View
                  key={mark.id}
                  style={{
                    flexDirection: 'row',
                    gap: 10,
                    paddingVertical: 8,
                    borderBottomWidth: i < decisions.length - 1 ? 1 : 0,
                    borderColor: theme.border
                  }}
                >
                  <Stamp text={clock(mark.momentMs)} />
                  <T size={14.5} style={{ flex: 1 }}>
                    {textOf(mark.text, 300) || t('Decision')}
                  </T>
                </View>
              ))
            : listOf(minutes?.decisions).map((text, i) => (
                <T key={i} size={14.5} style={{ paddingVertical: 6 }}>
                  {'· ' + textOf(text, 500)}
                </T>
              ))}
        </>
      ) : null}
      {live.length > 0 || listOf(minutes?.actionItems).length > 0 ? (
        <>
          {section(t('Action items'))}
          {live.length > 0 ? (
            <TaskList roomId={roomId} tasks={live} />
          ) : (
            listOf(minutes?.actionItems)
              .filter(isObject)
              .map((item, i) => (
                <View
                  key={i}
                  style={{ paddingVertical: 8, borderBottomWidth: 1, borderColor: theme.border }}
                >
                  <T size={15}>{textOf(item.task, 300)}</T>
                  <T size={12.5} muted>
                    {[textOf(item.owner, 80), textOf(item.due, 40)].filter(Boolean).join(' · ')}
                  </T>
                </View>
              ))
          )}
        </>
      ) : null}
      {listOf(minutes?.topics).length > 0 ? (
        <>
          {section(t('Topics'))}
          {listOf(minutes.topics)
            .filter(isObject)
            .map((topic, i) => (
              <View key={i} style={{ paddingVertical: 6 }}>
                <T size={14.5} weight={700}>
                  {textOf(topic.title, 300)}
                </T>
                <T size={14} color={theme.text2}>
                  {textOf(topic.summary, 2000)}
                </T>
              </View>
            ))}
        </>
      ) : null}
      {listOf(minutes?.openQuestions).length > 0 ? (
        <>
          {section(t('Open questions'))}
          {listOf(minutes.openQuestions).map((text, i) => (
            <T key={i} size={14.5} style={{ paddingVertical: 4 }}>
              {'· ' + textOf(text, 500)}
            </T>
          ))}
        </>
      ) : null}
      {listOf(minutes?.nextSteps).length > 0 ? (
        <>
          {section(t('Next steps'))}
          {listOf(minutes.nextSteps).map((text, i) => (
            <T key={i} size={14.5} style={{ paddingVertical: 4 }}>
              {'› ' + textOf(text, 500)}
            </T>
          ))}
        </>
      ) : null}
      {insights ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
          <Stat label={t('Length')} value={clock(insights.durationMs)} mono />
          <Stat
            label={t('Balance')}
            value={balanceLabel(numberOf(insights.balance), listOf(insights.people).length)}
          />
          <Stat label={t('Turns')} value={String(numberOf(insights.turns))} />
        </View>
      ) : null}
      {!notes.you || !numberOf(notes.you?.words) ? (
        <T size={12} muted style={{ marginTop: 10 }}>
          {t(
            'Your speaking (repeated words, fillers, pauses) needs your own transcript: turn transcription on in the lobby to see it here.'
          )}
        </T>
      ) : null}
      {minutes ? (
        <CapySays style={{ marginHorizontal: 0, marginTop: 14 }}>{aiNoticeText()}</CapySays>
      ) : null}
      {minutes ? <WriteNow roomId={roomId} callId={callId} spoken={spoken} again={here} /> : null}
      <FoundSection roomId={roomId} callId={callId} marks={marks} tasks={live} />
      <ChaptersSection roomId={roomId} callId={callId} transcript={transcript} onOpen={onOpenAt} />
    </ScrollView>
  )
}

// The agenda, item by item (8.1): covered or not, and how long it ran against its plan
function AgendaView({ notes, minutes }: { notes: any; minutes: any }) {
  const theme = useTheme()
  const fromMinutes = listOf(minutes?.agenda).filter(isObject)
  const plan = listOf(notes.agenda?.items || notes.meeting?.agenda).filter(isObject)
  if (fromMinutes.length === 0 && plan.length === 0) return null
  const rows = fromMinutes.length
    ? fromMinutes.map((row) => ({
        title: textOf(row.title, 300),
        covered: !!row.covered,
        summary: textOf(row.summary, 2000),
        plannedMin: numberOf(row.plannedMin),
        spentMin: numberOf(row.spentMin),
        overMin: numberOf(row.overMin)
      }))
    : plan.map((item) => {
        const spent = numberOf(item.spent)
        const minutes = numberOf(item.minutes)
        return {
          title: textOf(item.title, 300),
          covered: !!item.done,
          summary: '',
          plannedMin: minutes,
          spentMin: Math.round(spent / 60000),
          overMin: minutes && spent > minutes * 60000 ? Math.round(spent / 60000) - minutes : 0
        }
      })
  const covered = rows.filter((row) => row.covered).length
  return (
    <View style={{ marginTop: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <T size={16} weight={700} accessibilityRole='header'>
          {t('Agenda')}
        </T>
        <T size={12} mono muted>
          {t('{covered} of {total} covered', { covered, total: rows.length })}
        </T>
      </View>
      {rows.map((row, i) => (
        <View
          key={i}
          style={{
            flexDirection: 'row',
            gap: 10,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderColor: theme.border
          }}
        >
          <Icon
            name={row.covered ? 'check' : 'x'}
            size={18}
            color={row.covered ? theme.success : theme.text4}
          />
          <View style={{ flex: 1 }}>
            <T size={14.5} weight={600}>
              {row.title}
            </T>
            {row.summary ? (
              <T size={13} color={theme.text2}>
                {row.summary}
              </T>
            ) : !row.covered ? (
              <T size={13} muted>
                {t('Not covered')}
              </T>
            ) : null}
            {row.overMin > 0 ? (
              <T size={12} color={theme.warning}>
                {t('+{count} min over', { count: row.overMin })}
              </T>
            ) : null}
          </View>
          {row.spentMin || row.plannedMin ? (
            <T size={12} mono muted>
              {row.plannedMin
                ? t('{spent} / {planned} min', {
                    spent: row.spentMin ? String(row.spentMin) : '—',
                    planned: row.plannedMin
                  })
                : t('{count} min', { count: row.spentMin })}
            </T>
          ) : null}
        </View>
      ))}
    </View>
  )
}

function Stat({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  const theme = useTheme()
  return (
    <View
      style={{
        flex: 1,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 12,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border
      }}
      accessible
      accessibilityLabel={label + ': ' + value}
    >
      <T
        size={10.5}
        weight={600}
        color={theme.text4}
        style={{ letterSpacing: 1.05, textTransform: 'uppercase' }}
      >
        {label}
      </T>
      <T size={20} weight={700} mono={mono} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </T>
    </View>
  )
}

// 1 is everyone talking as much; 0 is one voice
function balanceLabel(balance: number, people: number) {
  if (people < 2) return '—'
  if (balance >= 0.75) return t('Even')
  if (balance >= 0.45) return t('Uneven')
  return t('One voice mostly')
}

// The call's tasks, live: checked off here, everyone sees it
function TaskList({ roomId, tasks }: { roomId: string; tasks: any[] }) {
  const theme = useTheme()
  const room = useRoom(roomId)
  if (tasks.length === 0) {
    return (
      <T size={14} muted>
        {t('None')}
      </T>
    )
  }
  return (
    <View>
      {tasks.map((task, i) => {
        const owner = task.owner ? room?.members.get(task.owner) : null
        const ownerName = task.owner
          ? owner?.me
            ? t('You')
            : owner
              ? owner.name || '#' + owner.tag
              : textOf(task.owner, 80)
          : ''
        const overdue = !task.done && task.dueAt > 0 && task.dueAt < Date.now()
        const due = task.dueAt
          ? new Date(task.dueAt).toLocaleDateString(lang, {
              weekday: 'short',
              month: 'short',
              day: 'numeric'
            })
          : textOf(task.due, 40)
        const sub = [
          ownerName,
          due ? (overdue ? t('{day} · overdue', { day: due }) : due) : '',
          task.momentMs ? t('from {time}', { time: clock(task.momentMs) }) : ''
        ]
          .filter(Boolean)
          .join(' · ')
        return (
          <View
            key={task.id}
            style={{
              flexDirection: 'row',
              gap: 10,
              alignItems: 'flex-start',
              paddingVertical: 10,
              borderBottomWidth: i < tasks.length - 1 ? 1 : 0,
              borderColor: theme.border
            }}
          >
            <Pressable
              accessibilityRole='checkbox'
              accessibilityState={{ checked: !!task.done }}
              accessibilityLabel={
                task.done
                  ? t('Mark as not done: {task}', { task: task.title })
                  : t('Mark as done: {task}', { task: task.title })
              }
              onPress={() =>
                bus.send({ type: 'set-task', roomId, task: { id: task.id, done: !task.done } })
              }
              hitSlop={10}
              style={{
                width: 24,
                height: 24,
                borderRadius: theme.ios ? 12 : 7,
                borderWidth: 2,
                borderColor: task.done ? theme.accent : theme.borderMuted,
                backgroundColor: task.done ? theme.accent : 'transparent',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {task.done ? <Icon name='check' size={14} color={theme.onAccent} /> : null}
            </Pressable>
            <View style={{ flex: 1 }}>
              <T
                size={15}
                color={task.done ? theme.text4 : theme.text}
                style={{ textDecorationLine: task.done ? 'line-through' : 'none' }}
              >
                {textOf(task.title, 300)}
              </T>
              {sub ? (
                <T size={12.5} color={overdue ? theme.danger : theme.text3}>
                  {sub}
                </T>
              ) : null}
            </View>
          </View>
        )
      })}
    </View>
  )
}

// ---- Transcript: one person's lines in a row, close together, read as one turn; the marks among them

function TranscriptView({
  roomId,
  notes,
  at,
  mark
}: {
  roomId: string
  notes: any
  at: number | null
  mark: string | null
}) {
  const theme = useTheme()
  const scroller = useRef<ScrollView>(null)
  const offsets = useRef(new Map<number, number>()).current
  const segments = listOf(notes.segments).filter(isObject)
  const marks = listOf(notes.marks).filter(isObject)
  if (segments.length === 0 && marks.length === 0) {
    return (
      <T size={14} muted style={{ paddingHorizontal: 20 }}>
        {t('Nothing was said, or nobody had transcription on.')}
      </T>
    )
  }
  type Turn =
    { kind: 'turn'; key: string; startMs: number; lines: any[] } | { kind: 'mark'; mark: any }
  const items: Turn[] = []
  let last: any = null
  let next = 0
  for (const segment of segments) {
    while (next < marks.length && marks[next].momentMs <= segment.startMs) {
      items.push({ kind: 'mark', mark: marks[next++] })
      last = null
    }
    const current = items[items.length - 1]
    if (
      !last ||
      last.key !== segment.key ||
      segment.startMs - last.endMs > 1500 ||
      current?.kind !== 'turn'
    ) {
      items.push({ kind: 'turn', key: segment.key, startMs: segment.startMs, lines: [segment] })
    } else current.lines.push(segment)
    last = segment
  }
  while (next < marks.length) items.push({ kind: 'mark', mark: marks[next++] })
  // the mark asked for, else (a mark this phone doesn't have) the first turn at that moment
  const byMark = mark
    ? items.findIndex((item) => item.kind === 'mark' && item.mark.id === mark)
    : -1
  const wanted =
    byMark >= 0
      ? byMark
      : at !== null && Number.isFinite(at)
        ? items.findIndex((item) => item.kind === 'turn' && item.startMs + 500 >= at)
        : -1
  return (
    <ScrollView ref={scroller} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28 }}>
      {items.map((item, i) => (
        <View
          key={i}
          onLayout={(event) => {
            offsets.set(i, event.nativeEvent.layout.y)
            if (i === wanted) {
              scroller.current?.scrollTo({
                y: Math.max(0, event.nativeEvent.layout.y - 80),
                animated: false
              })
            }
          }}
          style={
            i === wanted
              ? {
                  backgroundColor: theme.accentSoft,
                  borderRadius: 10,
                  marginHorizontal: -8,
                  paddingHorizontal: 8
                }
              : undefined
          }
        >
          {item.kind === 'mark' ? (
            <View
              style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 8 }}
            >
              <Icon
                name={item.mark.kind === 'decision' ? 'flag' : 'tasks'}
                size={16}
                color={theme.accent}
              />
              <T size={13} weight={700}>
                {item.mark.kind === 'decision' ? t('Decision') : t('Task')}
              </T>
              <T size={12} mono muted>
                {clock(item.mark.momentMs)}
              </T>
              <T size={12} muted style={{ flex: 1 }} numberOfLines={1}>
                {t('marked by {name}', {
                  name: who(roomId, item.mark.by).name || '#' + who(roomId, item.mark.by).tag
                })}
              </T>
            </View>
          ) : (
            <TurnView roomId={roomId} turn={item} />
          )}
          {item.kind === 'mark' && item.mark.text ? (
            <T size={14.5} style={{ marginStart: 24, marginBottom: 6 }}>
              {textOf(item.mark.text, 300)}
            </T>
          ) : null}
        </View>
      ))}
    </ScrollView>
  )
}

function TurnView({
  roomId,
  turn
}: {
  roomId: string
  turn: { key: string; startMs: number; lines: any[] }
}) {
  const theme = useTheme()
  const person = who(roomId, turn.key)
  const name = person.name || '#' + person.tag
  return (
    <View style={{ paddingVertical: 8, borderBottomWidth: 1, borderColor: theme.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <Avatar
          name={person.name || person.tag}
          look={person.look}
          photo={person.photo}
          size={24}
        />
        <T size={13.5} weight={700} color={theme.lookText[((person.look % 5) + 5) % 5]}>
          {person.me ? t('{name} (you)', { name }) : name}
        </T>
        <T size={12} mono muted>
          {clock(turn.startMs)}
        </T>
      </View>
      <T size={14.5} selectable style={{ writingDirection: 'auto' } as any}>
        {turn.lines.map((segment, i) =>
          segment.text ? (
            textOf(segment.text, 4000) + ' '
          ) : (
            <T key={i} size={14.5} muted>
              {t('(not transcribed)') + ' '}
            </T>
          )
        )}
      </T>
    </View>
  )
}

// ---- Insights: the meeting's numbers, from when each voice was heard

function InsightsView({ roomId, notes }: { roomId: string; notes: any }) {
  const theme = useTheme()
  const insights = isObject(notes.insights) ? notes.insights : null
  if (!insights) return null
  const people = listOf(insights.people).filter(isObject)
  const silences = isObject(insights.silences) ? insights.silences : { count: 0, longestMs: 0 }
  const known = (value: unknown) => (value === null || value === undefined ? '—' : String(value))
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <View style={{ width: '31%' }}>
          <Stat label={t('Length')} value={clock(insights.durationMs)} mono />
        </View>
        <View style={{ width: '31%' }}>
          <Stat label={t('People')} value={String(people.length)} />
        </View>
        <View style={{ width: '31%' }}>
          <Stat
            label={t('Balance')}
            value={balanceLabel(numberOf(insights.balance), people.length)}
          />
        </View>
        <View style={{ width: '48%' }}>
          <Stat
            label={t('Silences')}
            value={
              numberOf(silences.count) === 0
                ? t('None|silences')
                : t('{count} · longest {time}', {
                    count: numberOf(silences.count),
                    time: clock(silences.longestMs)
                  })
            }
          />
        </View>
        <View style={{ width: '48%' }}>
          <Stat label={t('Turns')} value={String(numberOf(insights.turns))} />
        </View>
      </View>
      <View
        style={{ flexDirection: 'row', height: 10, gap: 3, borderRadius: 5, overflow: 'hidden' }}
        accessibilityElementsHidden
      >
        {people
          .filter((person) => numberOf(person.talkMs) > 0)
          .map((person) => (
            <View
              key={person.key}
              style={{
                flex: Math.max(0.0001, numberOf(person.share)),
                borderRadius: 5,
                backgroundColor: theme.looks[((who(roomId, person.key).look % 5) + 5) % 5]
              }}
            />
          ))}
      </View>
      {people.map((person) => {
        const profile = who(roomId, person.key)
        const name = profile.name || '#' + profile.tag
        // As the desktop's 1.0.12 notes say them: the pace reads how someone spoke, so it is
        // yours only (as "Your speaking"); the voice detectors' overlaps are what they are, sound
        // over someone else's, never interruptions
        const facts: [string, string][] = [
          [t('Talked'), clock(person.talkMs)],
          [t('Words'), known(person.words)],
          ...(profile.me
            ? ([
                [t('Pace'), person.wpm ? t('{count} words a minute', { count: person.wpm }) : '—']
              ] as [string, string][])
            : []),
          [t('Turns'), String(numberOf(person.turns))],
          [t('Longest turn'), clock(person.longestTurnMs)],
          [t('Questions'), known(person.questions)],
          [t('Started over someone'), String(numberOf(person.interruptions))],
          [t('Talked over'), String(numberOf(person.interrupted))],
          [
            t('Starts after the last speaker'),
            person.avgResponseMs ? (numberOf(person.avgResponseMs) / 1000).toFixed(1) + ' s' : '—'
          ]
        ]
        return (
          <View
            key={person.key}
            style={{
              padding: 12,
              borderRadius: 14,
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: theme.border,
              gap: 8
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar
                name={profile.name || profile.tag}
                look={profile.look}
                photo={profile.photo}
                size={34}
              />
              <T size={15} weight={700} style={{ flex: 1 }} numberOfLines={1}>
                {profile.me ? t('{name} (you)', { name }) : name}
              </T>
              <T size={15} mono weight={700}>
                {Math.round(numberOf(person.share) * 100) + '%'}
              </T>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 }}>
              {facts.map(([label, value]) => (
                <View
                  key={label}
                  style={{ width: '50%', flexDirection: 'row', gap: 6, paddingEnd: 8 }}
                >
                  <T size={12.5} muted style={{ flex: 1 }} numberOfLines={2}>
                    {label}
                  </T>
                  <T size={12.5} mono>
                    {value}
                  </T>
                </View>
              ))}
            </View>
          </View>
        )
      })}
      {notes.you && numberOf(notes.you.words) > 0 ? <SpeakingView you={notes.you} /> : null}
      <T size={12} muted>
        {t(
          'Talk and turns come from when each mic picked up sound over its room’s noise; words and pace from the transcript.'
        )}
      </T>
    </ScrollView>
  )
}

// ---- Words for the export

function whenOf(notes: any) {
  const start = new Date(numberOf(notes.startedAt))
  const day =
    start.toDateString() === new Date().toDateString()
      ? t('Today')
      : capital(
          start.toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'short' })
        )
  const length = notes.endedAt
    ? ' · ' + lengthOf(notes.endedAt - notes.startedAt)
    : ' · ' + t('still going')
  const people = listOf(notes.people).length
  return (
    day +
    ', ' +
    timeOf(numberOf(notes.startedAt)) +
    length +
    ' · ' +
    (people === 1 ? t('1 person') : t('{count} people', { count: people }))
  )
}

function nameIn(roomId: string, key: string) {
  const person = who(roomId, key)
  return person.name || '#' + person.tag
}

function minutesText(roomId: string, notes: any, title: string) {
  const m = notes.minutes || {}
  const lines: string[] = [
    '# ' + (textOf(m.title, 300) || title),
    '',
    whenOf(notes),
    '',
    textOf(m.summary, 4000),
    ''
  ]
  const list = (heading: string, items: unknown, format: (entry: any) => string) => {
    const all = listOf(items)
    if (all.length === 0) return
    lines.push('## ' + heading, '')
    for (const entry of all) lines.push(format(entry))
    lines.push('')
  }
  list(t('Attendees'), notes.people, (p) => '- ' + nameIn(roomId, p.key))
  list(
    t('Agenda'),
    m.agenda,
    (a) => '- [' + (a.covered ? 'x' : ' ') + '] ' + a.title + (a.summary ? ': ' + a.summary : '')
  )
  list(t('Decisions'), m.decisions, (text) => '- ' + text)
  list(
    t('Action items'),
    m.actionItems,
    (a) => '- [ ] ' + a.task + (a.owner ? ' — ' + a.owner : '') + (a.due ? ' (' + a.due + ')' : '')
  )
  list(t('Topics'), m.topics, (topic) => '- **' + topic.title + '**: ' + topic.summary)
  list(t('Open questions'), m.openQuestions, (text) => '- ' + text)
  list(t('Next steps'), m.nextSteps, (text) => '- ' + text)
  return lines.join('\n').trim() + '\n'
}

function transcriptText(roomId: string, notes: any, title: string) {
  const lines: (string | { at: string; name: string; words: string[] })[] = [
    title,
    whenOf(notes),
    ''
  ]
  let last: any = null
  let turn: { at: string; name: string; words: string[] } | null = null
  for (const segment of listOf(notes.segments).filter(isObject)) {
    if (!segment.text) continue
    if (!last || last.key !== segment.key || segment.startMs - last.endMs > 1500) {
      turn = { at: clock(segment.startMs), name: nameIn(roomId, segment.key), words: [] }
      lines.push(turn)
    }
    turn!.words.push(segment.text)
    last = segment
  }
  return (
    lines
      .map((line) =>
        typeof line === 'string' ? line : `[${line.at}] ${line.name}: ${line.words.join(' ')}`
      )
      .join('\n')
      .trim() + '\n'
  )
}

function fileName(title: string) {
  const name = String(title)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 60)
  return name || t('Call')
}

async function copy(text: string) {
  try {
    await Clipboard.setStringAsync(text)
    toast(t('Copied'))
  } catch {
    toast(t("Couldn't copy"))
  }
}

// A .txt handed to the share sheet (iOS: Save to Files; Android: the apps that take text):
// nothing is written anywhere you didn't pick, the copy in the app's cache goes with it
async function saveText(name: string, text: string) {
  try {
    if (Platform.OS === 'ios') {
      const file = new File(Paths.cache, name + '.txt')
      if (file.exists) file.delete()
      file.create()
      file.write(text)
      await Share.share({ url: file.uri, title: name })
    } else {
      await Share.share({ message: text, title: name })
    }
  } catch {
    toast(t("Couldn't copy"))
  }
}
