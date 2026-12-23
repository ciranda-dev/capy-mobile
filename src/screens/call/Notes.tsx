import { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useTheme } from '../../theme/theme'
import { Icon, Screen, Segmented, T, TopBar } from '../../ui'
import { t } from '../../i18n'
import * as bus from '../../worker/bus'
import { useMe } from '../../store/me'
import { useRoom, getRoom, roomTitle } from '../../store/rooms'
import { minutesShown } from '../../ai/after-plan'
import { useMyMinutes } from './parts/PhoneNotes'
import { createNotesDoc, type NotesDoc } from './state/sharedNotes'
import { createSignal } from './state/store'
import { cleanResult } from './state/polls'
import * as questions from './state/questions'
import { cleanView } from './lib/questions'
import { isObject, listOf, textOf } from './lib/safe'
import { ActionSheet, type Action } from './parts/ActionSheet'
import { ResultCard } from './panel/PollsTab'
import { Questions } from './panel/QuestionsTab'
import { NotesEditor } from './panel/NotesTab'
import { sourcesOf } from '../../lib/approvals'
import { MinutesView } from './parts/MinutesView'
import { TranscriptView } from './parts/TranscriptView'
import { InsightsView } from './parts/InsightsView'
import { TaskList } from './parts/TaskList'
import { copy, fileName, minutesText, saveText, transcriptText, whenOf } from './parts/notesExport'
import { offered, read, useReadAloud } from '../../ai/readAloud'

const quiet = createSignal()

type Tab = 'minutes' | 'transcript' | 'insights' | 'tasks' | 'notes' | 'polls' | 'questions'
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
    asked &&
      ['minutes', 'transcript', 'insights', 'tasks', 'polls', 'questions', 'notes'].includes(
        asked
      ) &&
      !(asked === 'questions' && (!room || room.secure))
      ? asked
      : 'minutes'
  )
  const [notes, setNotes] = useState<any>(null)
  const seen = useRef<any>(null)
  const [exporting, setExporting] = useState(false)
  const [jump, setJump] = useState<number | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  const [source, setSource] = useState<'yours' | 'room'>('yours')
  const at = jump ?? (route.params?.at !== undefined ? Number(route.params.at) : null)
  const mark = focus ?? (route.params?.mark ? String(route.params.mark) : null)
  const openAt = (ms: number, id: string | null = null) => {
    setJump(ms)
    setFocus(id)
    setTab('transcript')
  }
  questions.signal.use()
  const asks = !!room && !room.secure
  useEffect(() => {
    if (asks && callId) return questions.watch(roomId, callId)
  }, [asks, roomId, callId])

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
      if (message.type === 'transcript-changed') bus.send({ type: 'get-notes', roomId, callId })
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

  const shared = useMemo<NotesDoc | null>(
    () =>
      roomId && callId && !getRoom(roomId)?.secure
        ? createNotesDoc({ roomId, callId, readOnly: true })
        : null,
    [roomId, callId]
  )
  useEffect(() => () => shared?.destroy(), [shared])
  ;(shared?.signal ?? quiet).use()

  const mine = useMyMinutes(roomId, callId)
  const roomMinutes = isObject(notes?.minutes) && !getRoom(roomId)?.secure ? notes.minutes : null
  const sources = sourcesOf(mine?.minutes, roomMinutes)
  const theRoom = sources.both && source === 'room'
  const shown = theRoom
    ? { minutes: roomMinutes, mine: roomMinutes.by === me?.key }
    : minutesShown(mine, isObject(notes?.minutes) ? notes.minutes : null, me?.key || '')
  const minutes = isObject(shown?.minutes) ? shown.minutes : null
  const here = !!mine?.minutes && !theRoom
  const roomText = !!roomMinutes && (!here || sources.same)
  const segments = listOf(notes?.segments).filter(isObject)
  const spoken = segments.some((segment) => segment.text)
  const askedHere = questions.viewOf(callId)?.questions ?? cleanView(notes).questions
  const shownNotes = notes ? { ...notes, questions: askedHere } : null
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
  if (asks) tabs.push({ value: 'questions', label: t('Questions') })
  const title =
    textOf(minutes?.title, 300) ||
    textOf(notes?.meeting?.title, 300) ||
    (room && roomTitle(room)
      ? t('Call in {room}', { room: roomTitle(room) })
      : t('Call in the room'))

  useReadAloud()
  const listen =
    notes && minutes && !room?.secure && offered()
      ? () =>
          read(minutesText(roomId, { ...shownNotes, minutes }, title), title, {
            secure: !!room?.secure
          })
      : null
  const exports: Action[] = []
  if (notes) {
    if (minutes) {
      exports.push({
        label: t('Copy minutes'),
        icon: 'copy',
        run: () => copy(minutesText(roomId, { ...shownNotes, minutes }, title))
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
        back={(room && roomTitle(room)) || t('Messages')}
        title={t('Call notes')}
        actions={
          <View style={{ flexDirection: 'row' }}>
            {listen ? (
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={t('Listen to {what}', { what: title })}
                onPress={listen}
                hitSlop={6}
                style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name='speaker' />
              </Pressable>
            ) : null}
            {exports.length ? (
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
            )}
          </View>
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
            notes={shownNotes}
            minutes={minutes}
            here={here}
            roomText={roomText}
            spoken={spoken}
            myKey={me?.key || ''}
            onOpenAt={openAt}
          />
        ) : tab === 'transcript' ? (
          <TranscriptView roomId={roomId} notes={notes} at={at} mark={mark} />
        ) : tab === 'insights' ? (
          <InsightsView roomId={roomId} notes={notes} />
        ) : tab === 'tasks' ? (
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}>
            <TaskList roomId={roomId} tasks={tasks} />
          </ScrollView>
        ) : tab === 'questions' ? (
          asks ? (
            <Questions
              roomId={roomId}
              callId={callId}
              padding={20}
              onOpenAt={(question) => openAt(question.answeredMs ?? 0, question.id)}
            />
          ) : null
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
