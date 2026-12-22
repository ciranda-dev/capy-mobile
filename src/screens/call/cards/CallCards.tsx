import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Avatar, Button, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { navigate } from '../../../navigation'
import { dayLabel, timeOf } from '../../../store/format'
import { getMe } from '../../../store/me'
import { useRoom } from '../../../store/rooms'
import { meetingOf } from '../../meetings/state'
import { lengthOf } from '../lib/clock'
import { listOf, numberOf, textOf, isObject } from '../lib/safe'
import { list, nextToEdit, putOnNext, scheduleNext, weekAfter } from '../lib/next'
import { nameOf, who } from '../state/calls'
import * as ballots from '../../../store/ballots'
import { approverNames } from '../parts/ApprovalCard'
import { offered, read, useReadAloud } from '../../../ai/readAloud'
import { missedCall, mayFollowUp } from '../lib/recapAi'
import { Missed } from './Missed'

const ROWS = 4
const FACES = 4
const COUNTS_HEIGHT = 36

export type EndedCall = {
  id: string
  startedAt: number
  endedAt: number | null
  people: string[]
  segments: number
  minutes: { title?: string } | null
  recap: any | null
}

export function CallCards({ roomId, call }: { roomId: string; call: EndedCall }) {
  if (!call || !isObject(call) || typeof call.id !== 'string' || !call.endedAt) return null
  return isObject(call.recap) ? (
    <RecapCard roomId={roomId} call={call} />
  ) : (
    <CallLine roomId={roomId} call={call} />
  )
}

const openNotes = (roomId: string, callId: string, more: Record<string, string | number> = {}) =>
  navigate('call.Notes', { roomId, callId, ...more })

function chipOf(call: EndedCall) {
  if (call.minutes) return { text: t('Minutes ready'), ok: true }
  if (numberOf(call.segments) > 0) return { text: t('Transcript'), ok: false }
  return { text: t('Notes'), ok: false }
}

function StateChip({ text, ok }: { text: string; ok: boolean }) {
  const theme = useTheme()
  return (
    <View
      style={{
        paddingVertical: 3,
        paddingHorizontal: 9,
        borderRadius: 999,
        backgroundColor: ok ? theme.successSoft : theme.surface2,
        borderWidth: 1,
        borderColor: ok ? theme.successBorder : theme.border,
        flexShrink: 1
      }}
    >
      <T size={12} weight={600} color={ok ? theme.success : theme.text2} numberOfLines={1}>
        {text}
      </T>
    </View>
  )
}

function CallLine({ roomId, call }: { roomId: string; call: EndedCall }) {
  const theme = useTheme()
  const names = listOf<string>(call.people).map((key) => nameOf(roomId, key))
  const meta =
    timeOf(call.startedAt) +
    ' · ' +
    lengthOf((call.endedAt as number) - call.startedAt) +
    (names.length === 0
      ? ''
      : ' · ' +
        (names.length <= 3
          ? names.join(', ')
          : t('{names} and {count} more', {
              names: names.slice(0, 2).join(', '),
              count: names.length - 2
            })))
  const chip = chipOf(call)
  const title = textOf(call.minutes?.title, 200) || t('Call')
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={title + ', ' + meta + ', ' + chip.text}
      accessibilityHint={t('Open the call’s notes')}
      onPress={() => openNotes(roomId, call.id)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 18,
        backgroundColor: pressed ? theme.rowPressed : theme.surface,
        borderWidth: 1,
        borderColor: theme.border
      })}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 12,
          backgroundColor: theme.successSoft,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name='phone' color={theme.success} />
      </View>
      <View style={{ flex: 1 }}>
        <T size={16} weight={700} numberOfLines={1}>
          {title}
        </T>
        <T size={13} muted numberOfLines={2}>
          {meta}
        </T>
      </View>
      <StateChip text={chip.text} ok={chip.ok} />
    </Pressable>
  )
}

function CountChip({
  icon,
  label,
  hint,
  onPress
}: {
  icon: string
  label: string
  hint: string
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      hitSlop={{ top: 5, bottom: 5 }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        minHeight: 34,
        paddingHorizontal: 11,
        borderRadius: 999,
        backgroundColor: pressed ? theme.rowPressed : theme.surface2,
        borderWidth: 1,
        borderColor: theme.border
      })}
    >
      <Icon name={icon} size={15} color={theme.text2} />
      <T size={13} weight={600} color={theme.text2} numberOfLines={1}>
        {label}
      </T>
    </Pressable>
  )
}

type Line = {
  kind: 'decision' | 'task'
  id: string
  text: string
  extra: string
  momentMs: number | null
}

function RecapCard({ roomId, call }: { roomId: string; call: EndedCall }) {
  ballots.useBallots()
  const theme = useTheme()
  const room = useRoom(roomId)
  const recap = call.recap
  const me = getMe()
  const people = [...new Set(listOf(recap.people).filter((key) => typeof key === 'string'))]
  const lengthMs = numberOf(recap.lengthMs)
  const plannedMin = numberOf(recap.plannedMin)
  const over = plannedMin > 0 && lengthMs > plannedMin * 60000
  const length = plannedMin
    ? t('{length} of {planned} planned', {
        length: lengthOf(lengthMs),
        planned: lengthOf(plannedMin * 60000)
      })
    : lengthOf(lengthMs)
  const decisions = listOf(recap.decisions).filter(isObject)
  const tasks = listOf(recap.tasks).filter(isObject)
  const checks = listOf(recap.checks).filter(isObject)
  const left = listOf(recap.undiscussed).filter(isObject)
  const ticked = checks.filter((item) => item.done).length
  const title = textOf(recap.title, 300) || textOf(call.minutes?.title, 300) || t('Call')
  const chip = chipOf(call)
  const when = dayLabel(call.startedAt) + ' ' + timeOf(call.startedAt)
  const came = people.length > 0 ? t('{count} came', { count: people.length }) : ''

  const owner = (value: unknown) => {
    const text = textOf(value, 200)
    if (!/^[0-9a-f]{64}$/.test(text)) return text
    return text === me?.key ? t('You') : nameOf(roomId, text)
  }
  const taskMoment = (id: string) => {
    const found = (room?.tasks || []).find((task) => task.id === id)
    const ms = found ? Number(found.momentMs) : NaN
    return Number.isFinite(ms) && ms >= 0 ? ms : null
  }
  const lines: Line[] = [
    ...decisions.map((item) => {
      const ms = Number(item.momentMs)
      return {
        kind: 'decision' as const,
        id: textOf(item.id, 200),
        text: textOf(item.text, 300) || t('Decision'),
        extra: '',
        momentMs: Number.isFinite(ms) && ms >= 0 ? ms : null
      }
    }),
    ...tasks.map((task) => ({
      kind: 'task' as const,
      id: textOf(task.id, 200),
      text: textOf(task.title, 300) || t('Task'),
      extra: [owner(task.owner), textOf(task.due, 40)].filter(Boolean).join(' · '),
      momentMs: taskMoment(textOf(task.id, 200))
    }))
  ].sort((a, b) => (a.momentMs ?? Infinity) - (b.momentMs ?? Infinity))
  const shown = lines.slice(0, ROWS)
  const more = lines.length - shown.length

  useReadAloud()
  const listen = () =>
    read(
      [
        title,
        people.length > 0
          ? t('{names} came', { names: list(people.map((key) => nameOf(roomId, key))) })
          : t('Nobody else came'),
        length,
        ...[
          [t('Decisions'), decisions.map((item) => textOf(item.text, 300))],
          [
            t('Tasks'),
            tasks.map((task) =>
              [textOf(task.title, 300), owner(task.owner), textOf(task.due, 40)]
                .filter(Boolean)
                .join(', ')
            )
          ],
          [t('Not covered'), left.map((item) => textOf(item.title, 300))]
        ].flatMap(([name, rows]) => (rows.length ? [name as string, ...rows] : []))
      ].join('\n'),
      title,
      { secure: !!room?.secure }
    )

  const openLine = (line: Line) =>
    line.momentMs !== null
      ? openNotes(roomId, call.id, { tab: 'transcript', at: line.momentMs, mark: line.id })
      : openNotes(roomId, call.id, { tab: 'minutes' })

  const counts: { icon: string; label: string; hint: string; run: () => void }[] = []
  if (decisions.length > 0) {
    counts.push({
      icon: 'flag',
      label:
        decisions.length === 1
          ? t('1 decision')
          : t('{count} decisions', { count: decisions.length }),
      hint: t('Open this call’s decisions'),
      run: () => navigate('rooms.Decisions', { roomId, callId: call.id })
    })
  }
  if (tasks.length > 0) {
    counts.push({
      icon: 'tasks',
      label: tasks.length === 1 ? t('1 new task') : t('{count} new tasks', { count: tasks.length }),
      hint: t('Open the room’s tasks'),
      run: () => navigate('rooms.Tasks', { roomId })
    })
  }
  if (checks.length > 0) {
    counts.push({
      icon: 'check2',
      label:
        checks.length === 1
          ? t('{done}/1 note checked', { done: ticked })
          : t('{done}/{count} notes checked', { done: ticked, count: checks.length }),
      hint: t('Open the call’s notes'),
      run: () => openNotes(roomId, call.id, { tab: 'notes' })
    })
  }

  const mine = !!me && people.includes(me.key)
  const others = people.filter((key) => key !== me?.key)
  const names = [...others.map((key) => nameOf(roomId, key)), ...(mine ? [t('you')] : [])]
  const faces = [...others, ...(mine && me ? [me.key] : [])].slice(0, FACES)

  const occurrence = textOf(recap.occurrence, 40)
  const onNext =
    recap.meetingId && left.length ? nextToEdit(roomId, recap.meetingId, occurrence) : null
  const schedule = () => {
    const data: any = recap.meetingId ? meetingOf(roomId, recap.meetingId) : null
    const began = new Date(call.startedAt + 7 * 24 * 60 * 60 * 1000)
    const pad = (n: number) => String(n).padStart(2, '0')
    scheduleNext(roomId, {
      title: textOf(recap.title, 300),
      minutes: plannedMin || undefined,
      template: data?.template,
      date:
        weekAfter(occurrence) ||
        began.getFullYear() + '-' + pad(began.getMonth() + 1) + '-' + pad(began.getDate()),
      time: data?.time || pad(began.getHours()) + ':' + pad(began.getMinutes() >= 30 ? 30 : 0),
      tz: data?.tz,
      agenda: listOf(recap.agenda)
        .filter(isObject)
        .map((item) => ({ title: textOf(item.title, 300), minutes: numberOf(item.minutes) })),
      people: people.map((key) => nameOf(roomId, key))
    })
  }

  const metaLabel = [when, length, came].filter(Boolean).join(' · ')
  return (
    <View
      style={{
        borderRadius: 18,
        backgroundColor: theme.surfaceRaised,
        borderWidth: 1,
        borderColor: theme.border,
        overflow: 'hidden'
      }}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Recap') + ', ' + title + ', ' + metaLabel + ', ' + chip.text}
        accessibilityHint={t('Open the call’s notes')}
        onPress={() => openNotes(roomId, call.id)}
        style={({ pressed }) => ({
          paddingTop: 12,
          paddingBottom: 8,
          paddingHorizontal: 14,
          backgroundColor: pressed ? theme.rowPressed : 'transparent'
        })}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            minHeight: 24
          }}
        >
          <T size={10.5} mono color={theme.text4} style={{ letterSpacing: 1.05 }}>
            {t('RECAP')}
          </T>
          <StateChip text={chip.text} ok={chip.ok} />
        </View>
        <T size={17} weight={700} style={{ marginTop: 4 }} numberOfLines={2}>
          {title}
        </T>
        <T size={13} muted style={{ marginTop: 2 }}>
          {when + ' · '}
          <T size={13} mono color={over ? theme.warning : theme.text3}>
            {length}
          </T>
          {came ? ' · ' + came : ''}
        </T>
      </Pressable>

      <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
        {!room?.secure && missedCall(room?.calls, me?.key)?.id === call.id ? (
          <Missed
            roomId={roomId}
            call={call}
            onMoment={(momentMs) =>
              momentMs !== null
                ? openNotes(roomId, call.id, { tab: 'transcript', at: momentMs })
                : openNotes(roomId, call.id, { tab: 'minutes' })
            }
          />
        ) : null}
        {counts.length > 0 ? (
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 8,
              minHeight: COUNTS_HEIGHT,
              alignItems: 'center',
              marginTop: 4
            }}
          >
            {counts.map((count) => (
              <CountChip
                key={count.icon}
                icon={count.icon}
                label={count.label}
                hint={count.hint}
                onPress={count.run}
              />
            ))}
          </View>
        ) : null}

        {counts.length === 0 || lines.length > 0 || left.length > 0 ? (
          <View
            style={{
              marginTop: 8,
              borderTopWidth: 1,
              borderColor: theme.border,
              paddingTop: 6
            }}
          >
            {counts.length === 0 ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  minHeight: COUNTS_HEIGHT
                }}
              >
                <Icon name='clock' size={16} color={theme.text3} />
                <T size={14} muted style={{ flex: 1 }}>
                  {t('Nothing was marked in this call')}
                </T>
              </View>
            ) : null}
            {shown.map((line) => (
              <Pressable
                key={line.kind + line.id}
                accessibilityRole='button'
                accessibilityLabel={
                  (line.kind === 'decision' ? t('Decision') : t('Task')) +
                  ': ' +
                  line.text +
                  (line.extra ? ', ' + line.extra : '') +
                  (line.momentMs !== null ? ', ' + timeOf(call.startedAt + line.momentMs) : '')
                }
                onPress={() => openLine(line)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  gap: 10,
                  minHeight: 40,
                  paddingVertical: 9,
                  marginHorizontal: -6,
                  paddingHorizontal: 6,
                  borderRadius: 8,
                  backgroundColor: pressed ? theme.rowPressed : 'transparent'
                })}
              >
                <View style={{ paddingTop: 2 }}>
                  <Icon name={line.kind === 'decision' ? 'flag' : 'tasks'} size={16} />
                </View>
                <T size={14} style={{ flex: 1 }} numberOfLines={2}>
                  {line.text}
                  {line.extra ? (
                    <T size={14} muted>
                      {' · ' + line.extra}
                    </T>
                  ) : null}
                </T>
                {line.momentMs !== null ? (
                  <T size={12} mono muted style={{ paddingTop: 2 }}>
                    {timeOf(call.startedAt + line.momentMs)}
                  </T>
                ) : null}
              </Pressable>
            ))}
            {more > 0 ? (
              <Pressable
                accessibilityRole='button'
                accessibilityHint={t('Open the call’s notes')}
                onPress={() => openNotes(roomId, call.id, { tab: 'minutes' })}
                style={({ pressed }) => ({
                  alignSelf: 'flex-start',
                  paddingVertical: 4,
                  paddingHorizontal: 6,
                  marginHorizontal: -6,
                  borderRadius: 8,
                  backgroundColor: pressed ? theme.rowPressed : 'transparent'
                })}
              >
                <T size={12} mono muted>
                  {t('+{count} more', { count: more })}
                </T>
              </Pressable>
            ) : null}
            {left.length > 0 ? (
              <View style={{ flexDirection: 'row', gap: 10, paddingVertical: 6 }}>
                <View style={{ paddingTop: 2 }}>
                  <Icon name='x' size={16} color={theme.text3} />
                </View>
                <T size={14} muted style={{ flex: 1 }} numberOfLines={3}>
                  <T size={14} weight={700} color={theme.text3}>
                    {t('Not covered')}
                  </T>
                  {' · ' +
                    left
                      .slice(0, ROWS)
                      .map((item) => textOf(item.title, 300))
                      .join(' · ') +
                    (left.length > ROWS
                      ? ' · ' + t('+{count} more', { count: left.length - ROWS })
                      : '')}
                </T>
              </View>
            ) : null}
          </View>
        ) : null}

        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}
          accessible
          accessibilityLabel={
            others.length > 0 ? t('{names} came', { names: list(names) }) : t('Nobody else came')
          }
        >
          {others.length > 0 ? (
            <>
              <View style={{ flexDirection: 'row' }}>
                {faces.map((key, i) => {
                  const person = who(roomId, key)
                  return (
                    <View
                      key={key}
                      style={{
                        marginStart: i === 0 ? 0 : -6,
                        borderRadius: 12,
                        borderWidth: 1.5,
                        borderColor: theme.surfaceRaised
                      }}
                    >
                      <Avatar
                        name={person.name || person.tag}
                        look={person.look}
                        photo={person.photo}
                        size={20}
                      />
                    </View>
                  )
                })}
              </View>
              <T size={13} muted style={{ flex: 1 }} numberOfLines={2}>
                {list(names)}
              </T>
            </>
          ) : (
            <T size={13} muted style={{ flex: 1 }}>
              {t('Nobody else came')}
            </T>
          )}
        </View>

        <Approved roomId={roomId} callId={call.id} />

        {!room?.secure && offered() ? (
          <Button
            small
            icon='speaker'
            style={{ marginTop: 12, alignSelf: 'flex-start' }}
            label={t('Listen')}
            accessibilityLabel={t('Listen to {what}', { what: title })}
            onPress={listen}
          />
        ) : null}

        {!room?.secure && mayFollowUp(call, me?.key) ? (
          <Button
            wide
            icon='ai'
            style={{ marginTop: 12 }}
            label={t('Draft a follow-up')}
            onPress={() => navigate('call.FollowUp', { roomId, callId: call.id })}
          />
        ) : null}
        {onNext ? (
          <Button
            wide
            style={{ marginTop: 12 }}
            label={t('Put the rest on the next meeting')}
            onPress={() =>
              putOnNext(
                roomId,
                recap.meetingId,
                occurrence,
                left.map((item) => ({
                  title: textOf(item.title, 300),
                  minutes: numberOf(item.minutes)
                }))
              )
            }
          />
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: onNext ? 8 : 12 }}>
          <Button
            shrink
            style={{ flex: 1 }}
            label={t('Open notes')}
            onPress={() => openNotes(roomId, call.id)}
          />
          <Button
            shrink
            kind='primary'
            style={{ flex: 1 }}
            label={t('Schedule the next one')}
            onPress={schedule}
          />
        </View>
      </View>
    </View>
  )
}

function Approved({ roomId, callId }: { roomId: string; callId: string }) {
  const theme = useTheme()
  const approval = ballots.approvalsOf(roomId, callId)
  if (!approval || approval.by.length === 0) return null
  const names = approverNames(roomId, approval.by)
  const text =
    names.length <= 3
      ? t('Minutes approved by {names}', { names: list(names) })
      : t('Minutes approved by {first}, {second} and {count} more', {
          first: names[0],
          second: names[1],
          count: names.length - 2
        })
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
      <Icon name='check2' size={16} color={theme.success} />
      <T size={13} muted style={{ flex: 1 }} numberOfLines={2}>
        {text}
      </T>
    </View>
  )
}
