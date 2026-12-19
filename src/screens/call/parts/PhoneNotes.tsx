// What this phone prepares of a call's notes by itself (src/ai/after-call.ts), as the desktop's
// notes.js preparingCard, foundView and chapters show it: a row per helper (your minutes, the
// decisions and tasks, the open questions, the chapters) with its own state, "Write the notes now"
// for a call nobody prepared here, the suggestions the AI found (nothing is saved until a tap), and
// the chapters this phone kept. Your own minutes, written here, show first (useMyMinutes).
import { useEffect, useState } from 'react'
import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { AiNotice, Button, Chip, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { useMe } from '../../../store/me'
import * as ai from '../../../ai'
import * as afterCall from '../../../ai/after-call'
import * as found from '../../../ai/found'
import { shareOf, ROWS, type Row, type RowName } from '../../../ai/after-plan'
import { clock } from '../lib/clock'

// Your minutes of a call, as this phone kept them ({ minutes, model, at } or null), read again when
// this phone writes them
export function useMyMinutes(roomId: string, callId: string) {
  const { me } = useMe()
  const [mine, setMine] = useState<any>(null)
  useEffect(() => {
    if (!me || !roomId || !callId || !ai.snapshot().available) return
    let live = true
    const read = () =>
      ai
        .myMinutes(me.key + '/' + roomId, callId)
        .then((kept) => live && setMine(kept))
        .catch(() => {})
    read()
    const off = afterCall.onMine((id) => {
      if (id === callId) read()
    })
    return () => {
      live = false
      off()
    }
  }, [me, roomId, callId])
  return mine
}

const ROW_NAMES: Record<RowName, string> = {
  minutes: 'Minutes',
  findings: 'Decisions and tasks',
  questions: 'Open questions',
  chapters: 'Chapters'
}

function rowLine(name: RowName, row: Row) {
  if (row.state === 'running') {
    const counted =
      Number.isInteger(row.done) && Number.isInteger(row.total) && (row.total ?? 0) > 1
    if (!counted) return name === 'minutes' || name === 'chapters' ? t('Writing…') : t('Reading…')
    const counts = { done: row.done, total: row.total }
    return name === 'minutes' || name === 'chapters'
      ? t('Writing · {done} of {total} parts', counts)
      : t('Reading · {done} of {total} parts', counts)
  }
  if (row.state === 'done') {
    if (name === 'findings') {
      const decisions = row.decisions ?? 0
      const tasks = row.tasks ?? 0
      if (decisions === 0 && tasks === 0) return t('Nothing found')
      return [
        decisions === 1 ? t('1 decision') : t('{count} decisions', { count: decisions }),
        tasks === 1 ? t('1 task') : t('{count} tasks', { count: tasks })
      ].join(' · ')
    }
    if (name === 'questions') {
      const count = row.count ?? 0
      return count === 0 ? t('Nothing found') : t('{count} found', { count })
    }
    if (name === 'chapters') {
      const count = row.count ?? 0
      return count === 1 ? t('1 chapter') : t('{count} chapters', { count })
    }
    return t('Done')
  }
  if (row.state === 'failed') return t('Couldn’t finish')
  if (row.state === 'skipped') return t('Didn’t run')
  if (row.state === 'off') return t('Off in Settings')
  return t('Waiting')
}

// The card while (and after) this phone prepares the notes: every row keeps one height (10.8)
export function PreparedCard({ roomId, callId }: { roomId: string; callId: string }) {
  const theme = useTheme()
  const state = afterCall.useAfterCall(callId)
  if (!state?.rows && !state?.error && !state?.hold) return null
  const rows = state.rows
  const busy = state.step !== null
  const title = busy
    ? afterCall.inACall()
      ? t('Prepared once you are out of calls')
      : state.step === 'waiting'
        ? t('Waiting its turn')
        : t('Preparing your notes')
    : t('Prepared on this phone')
  return (
    <View
      style={{
        padding: 14,
        borderRadius: 16,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border,
        gap: 10
      }}
      accessibilityLabel={t('What this phone prepares')}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T size={15} weight={700} style={{ flex: 1 }} accessibilityRole='header'>
          {title}
        </T>
        <Chip small kind='accent' icon='ai' label={t('AI on this phone')} />
      </View>
      {state.hold ? (
        <T size={13} color={theme.warning}>
          {t(state.hold)}
        </T>
      ) : null}
      {rows
        ? ROWS.map((name) => {
            const row = rows[name]
            const share = shareOf(row)
            const failed = row.state === 'failed'
            const tile =
              row.state === 'done'
                ? { icon: 'check', bg: theme.successSoft, fg: theme.success }
                : failed || row.state === 'skipped'
                  ? { icon: 'x', bg: theme.dangerSoft, fg: theme.danger }
                  : row.state === 'running'
                    ? { icon: 'ai', bg: theme.accentSoft, fg: theme.accent }
                    : { icon: 'clock', bg: theme.surface2, fg: theme.text3 }
            return (
              <View
                key={name}
                style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}
                accessible
                accessibilityLabel={t(ROW_NAMES[name]) + ': ' + rowLine(name, row)}
              >
                <View
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 8,
                    backgroundColor: tile.bg,
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <Icon name={tile.icon} size={16} color={tile.fg} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <T size={15} weight={600}>
                    {t(ROW_NAMES[name])}
                  </T>
                  <T size={12.5} mono muted numberOfLines={1}>
                    {rowLine(name, row)}
                  </T>
                  {failed && row.error ? (
                    <T size={12.5} color={theme.danger} numberOfLines={3}>
                      {t(row.error)}
                    </T>
                  ) : null}
                  {share !== null ? (
                    <View
                      style={{
                        height: 4,
                        borderRadius: 2,
                        backgroundColor: theme.surface2,
                        overflow: 'hidden'
                      }}
                    >
                      <View
                        style={{
                          width: `${Math.round(share * 100)}%`,
                          height: 4,
                          backgroundColor: theme.accent
                        }}
                      />
                    </View>
                  ) : null}
                </View>
                {failed ? (
                  <Button
                    small
                    label={t('Try again')}
                    onPress={() =>
                      afterCall.retry(
                        roomId,
                        callId,
                        name === 'minutes' ? 'minutes' : name === 'chapters' ? 'chapters' : 'found'
                      )
                    }
                  />
                ) : null}
              </View>
            )
          })
        : null}
      {state.error && !busy ? (
        <View style={{ gap: 8 }}>
          <T size={13} color={theme.danger}>
            {t('Couldn’t prepare all of your notes: {error}', { error: t(state.error) })}
          </T>
          <View style={{ flexDirection: 'row' }}>
            <Button
              small
              icon='ai'
              label={t('Try again')}
              onPress={() => afterCall.retry(roomId, callId)}
            />
          </View>
        </View>
      ) : null}
    </View>
  )
}

// "Write the notes now": a tap prepares this call's notes on this phone at once (past the battery
// and the heat, never in a call). `again`: your minutes are here; it writes them again
export function WriteNow({
  roomId,
  callId,
  spoken,
  again
}: {
  roomId: string
  callId: string
  spoken: boolean
  again: boolean
}) {
  const state = afterCall.useAfterCall(callId)
  const models = ai.useAi()
  const llm = models.kinds.llm.downloaded.length > 0
  if (!spoken || !llm || !models.available) return null
  const busy = !!state?.step
  if (busy) return null
  return (
    <View style={{ flexDirection: 'row', marginTop: 12 }}>
      <Button
        small={again}
        kind={again ? 'quiet' : 'primary'}
        icon='ai'
        label={again ? t('Write them again') : t('Write the notes now')}
        disabled={afterCall.inACall()}
        onPress={() =>
          again ? afterCall.retry(roomId, callId, 'minutes') : afterCall.writeNow(roomId, callId)
        }
      />
    </View>
  )
}

// What the AI found in the call, on this phone: decisions and tasks to add, questions left open
export function FoundSection({
  roomId,
  callId,
  marks,
  tasks
}: {
  roomId: string
  callId: string
  marks: any[]
  tasks: any[]
}) {
  const theme = useTheme()
  found.useFound(callId)
  const { decisions, tasks: offered, questions } = found.suggestions(callId, { marks, tasks })
  const open = [...decisions, ...offered, ...(questions || [])]
  if (open.length === 0) return null
  return (
    <View style={{ marginTop: 16, gap: 8 }}>
      <View style={{ gap: 2 }}>
        <T size={16} weight={700} accessibilityRole='header'>
          {t('Found in this call')}
        </T>
        <T size={12} muted>
          {t('AI on this phone · nothing is saved until you add it')}
        </T>
      </View>
      {open.map((item) => (
        <FoundCard key={item.id} roomId={roomId} callId={callId} item={item} />
      ))}
      <AiNotice />
      <View style={{ height: 1, backgroundColor: theme.border, marginTop: 4 }} />
    </View>
  )
}

function FoundCard({ roomId, callId, item }: { roomId: string; callId: string; item: found.Item }) {
  const theme = useTheme()
  const isTask = item.kind === 'task'
  const isQuestion = item.kind === 'question'
  const text = isQuestion ? item.question : isTask ? item.title : item.text
  const settledText = item.status
    ? {
        added: t('Added to decisions'),
        made: t('Task added'),
        kept: t('Added as a task for the next meeting'),
        present: isTask ? t('Already in the tasks') : t('Already in the decisions'),
        dismissed: ''
      }[item.status]
    : ''
  return (
    <View
      style={{
        padding: 12,
        borderRadius: 14,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border,
        gap: 6
      }}
    >
      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        <T size={10.5} mono weight={700} color={theme.accent} style={{ letterSpacing: 1 }}>
          {isQuestion ? t('OPEN QUESTION') : isTask ? t('TASK') : t('DECISION')}
        </T>
        <T size={10.5} mono muted style={{ letterSpacing: 1 }}>
          {'· ' + t('AI SUGGESTION')}
        </T>
        <View style={{ flex: 1 }} />
        <T size={11.5} mono muted>
          {clock(item.momentMs)}
        </T>
      </View>
      <T size={14.5}>{String(text || '')}</T>
      {isTask && (item.owner || item.due) ? (
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          {item.owner ? (
            <Chip small label={t('Owner · {name}', { name: String(item.owner).slice(0, 80) })} />
          ) : null}
          {item.due ? (
            <Chip small label={t('Due · {when}', { when: String(item.due).slice(0, 40) })} />
          ) : null}
        </View>
      ) : null}
      {item.quote ? (
        <T size={12.5} muted style={{ fontStyle: 'italic' }} numberOfLines={3}>
          {'“' + item.quote + '”'}
        </T>
      ) : null}
      {settledText ? (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Icon name='check' size={15} color={theme.success} />
          <T size={13} color={theme.success}>
            {settledText}
          </T>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
          <Button
            small
            kind='quiet'
            label={t('Dismiss')}
            disabled={!!item.pending}
            onPress={() => found.dismiss(callId, item)}
          />
          <Button
            small
            kind='primary'
            label={
              isQuestion ? t('Make a task') : isTask ? t('Add as task') : t('Add to decisions')
            }
            busy={!!item.pending}
            onPress={() =>
              isQuestion
                ? found.questionToTask(roomId, callId, item)
                : isTask
                  ? found.addTask(roomId, callId, item)
                  : found.addDecision(roomId, callId, item)
            }
          />
        </View>
      )}
    </View>
  )
}

// The chapters this phone kept of a call (11.24): a tap opens the transcript at its moment
export function ChaptersSection({
  roomId,
  callId,
  transcript,
  onOpen
}: {
  roomId: string
  callId: string
  transcript: { name: string; startMs: number; text: string }[]
  onOpen: (startMs: number) => void
}) {
  const theme = useTheme()
  const { me } = useMe()
  const state = afterCall.useAfterCall(callId)
  const [list, setList] = useState<{ startMs: number; title: string }[] | null>(null)
  const done = state?.rows?.chapters?.state === 'done'
  useEffect(() => {
    if (!me || !roomId || !callId || !ai.snapshot().available) return
    let live = true
    ai.chapters(me.key + '/' + roomId, callId, transcript, { mode: 'cached' })
      .promise.then((answer) => {
        if (live) setList(Array.isArray(answer?.chapters) ? answer.chapters : null)
      })
      .catch(() => {})
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, roomId, callId, done])
  if (!list || list.length === 0) return null
  return (
    <View style={{ marginTop: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T size={16} weight={700} accessibilityRole='header' style={{ flex: 1 }}>
          {t('Chapters')}
        </T>
        <Chip small kind='accent' icon='ai' label={t('AI on this phone')} />
      </View>
      {list.map((chapter) => (
        <Pressable
          key={chapter.startMs + chapter.title}
          accessibilityRole='button'
          onPress={() => onOpen(chapter.startMs)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            gap: 10,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderColor: theme.border,
            backgroundColor: pressed ? theme.rowPressed : 'transparent'
          })}
        >
          <T size={12.5} mono muted style={{ width: 52 }}>
            {clock(chapter.startMs)}
          </T>
          <T size={14.5} style={{ flex: 1 }}>
            {chapter.title}
          </T>
        </Pressable>
      ))}
      <AiNotice style={{ marginTop: 8 }} />
    </View>
  )
}
