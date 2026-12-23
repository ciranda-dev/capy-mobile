import { Pressable, View, ScrollView } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { aiNoticeText, CapySays, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { useRoom } from '../../../store/rooms'
import { dayLabel, sameDay, timeOf } from '../../../store/format'
import { useAi } from '../../../ai'
import { who } from '../state/calls'
import { StepsCard } from '../cards/StepsCard'
import { clock } from '../lib/clock'
import { isObject, listOf, numberOf, textOf } from '../lib/safe'
import { cleanView, minutesOf } from '../lib/questions'
import { votesOf } from './notesExport'
import { Stamp } from '../panel/TranscriptTab'
import { ApprovalCard } from './ApprovalCard'
import { ChaptersSection, FoundSection, PreparedCard, WriteNow } from './PhoneNotes'
import { Stat, balanceLabel } from './InsightsView'
import { TaskList } from './TaskList'

export function MinutesView({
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
  here: boolean
  roomText: boolean
  spoken: boolean
  myKey: string
  onOpenAt: (ms: number, mark?: string) => void
}) {
  const theme = useTheme()
  const room = useRoom(roomId)
  const callId = notes.callId
  const llmHere = useAi().kinds.llm.downloaded.length > 0
  const marks = listOf(notes.marks).filter(isObject)
  const decisions = marks.filter((mark) => mark.kind === 'decision')
  const asked = minutesOf(cleanView(notes).questions)
  const questions = [...asked.answered, ...asked.open]
  const live = (room?.tasks || []).filter((task) => task.callId === callId)
  const insights = isObject(notes.insights) ? notes.insights : null
  const by = minutes?.by ? who(roomId, minutes.by) : null
  const mine = !!by && (by.me || minutes.by === myKey)
  const transcript = listOf(notes.segments)
    .filter((segment) => isObject(segment) && segment.text)
    .map((segment) => ({
      name: segment.name || who(roomId, segment.key).name || '',
      startMs: segment.startMs,
      text: segment.text
    }))
  const section = (heading: string) => (
    <T size={16} weight={700} style={{ marginTop: 14 }} accessibilityRole='header'>
      {heading}
    </T>
  )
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
      {questions.length > 0 ? (
        <>
          {section(t('Questions'))}
          {questions.map((question, i) => (
            <Pressable
              key={question.id}
              accessibilityRole={question.answeredMs !== null ? 'link' : undefined}
              disabled={question.answeredMs === null}
              onPress={() => onOpenAt(question.answeredMs ?? 0, question.id)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                gap: 10,
                paddingVertical: 8,
                borderBottomWidth: i < questions.length - 1 ? 1 : 0,
                borderColor: theme.border,
                backgroundColor: pressed ? theme.rowPressed : 'transparent'
              })}
            >
              {question.answeredMs !== null ? <Stamp text={clock(question.answeredMs)} /> : null}
              <T size={14.5} style={{ flex: 1, writingDirection: 'auto' } as any}>
                {question.text}
                <T size={12.5} muted>
                  {' · ' +
                    [
                      question.answered ? t('answered|question') : t('open|question'),
                      votesOf(question.votes)
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                </T>
              </T>
            </Pressable>
          ))}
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
