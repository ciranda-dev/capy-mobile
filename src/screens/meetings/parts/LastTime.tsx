// "Last time" (11.19), the desktop's call/last-time.js: a repeating meeting opens with what its
// previous occurrence left in the room. No AI: the decisions that were marked, the tasks still
// open, the notes and what the agenda never got to, all read from what the room holds
// (workers/lib/recap.js, asked with 'get-last-time'). Folded until someone opens it (this phone
// remembers the choice); its header already says what it holds. A meeting that doesn't repeat has
// none, and a secure room has no meetings at all.
// Shared: the call area's lobby and Agenda tab use it too (agendaTitles + onAdd there, to put what
// the agenda left out on this one).
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import * as bus from '../../../worker/bus'
import * as settings from '../../../store/settings'
import { useTheme } from '../../../theme/theme'
import { AiNotice, Button, Icon, T } from '../../../ui'
import { t, lang, capital } from '../../../i18n'
import { meetingOf, person, repeats, useMeetings } from '../state'
import { dayOfDate } from '../time'

const WAIT = 20000 // ms the room gets to answer before the card says it didn't
const FOLDED = 'lastTimeFolded'
const KEY = /^[0-9a-f]{64}$/

type Last = {
  occurrence?: string
  decisions?: { text?: string }[]
  tasks?: { title?: string; owner?: string; due?: string }[]
  undiscussed?: { title?: string }[]
  notes?: {
    summary?: string
    lines?: { kind?: string; text?: string; done?: boolean }[]
    open?: number
    total?: number
  }
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '')
const list = (value: unknown): any[] =>
  Array.isArray(value) ? value.filter((one) => one && typeof one === 'object') : []

// Whether a card is worth making for this occurrence: it belongs to a meeting that repeats
export function hasLastTime(roomId: string, meetingId: string | null | undefined) {
  const meeting = meetingId ? meetingOf(roomId, meetingId) : null
  return !!meeting && repeats(meeting)
}

function dateText(day: unknown) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return ''
  return capital(
    new Intl.DateTimeFormat(lang === 'en' ? undefined : lang, {
      day: 'numeric',
      month: 'short'
    }).format(dayOfDate(day))
  )
}

function counts(last: Last) {
  const out: string[] = []
  const decisions = list(last.decisions).length
  const tasks = list(last.tasks).length
  if (decisions > 0) {
    out.push(decisions === 1 ? t('1 decision') : t('{count} decisions', { count: decisions }))
  }
  if (tasks > 0) out.push(tasks === 1 ? t('1 open') : t('{count} open', { count: tasks }))
  return out
}

export function LastTime({
  roomId,
  meetingId,
  occurrence,
  agendaTitles,
  onAdd
}: {
  roomId: string
  meetingId: string
  occurrence: string
  agendaTitles?: () => string[]
  onAdd?: (items: { title: string; minutes?: number }[]) => void
}) {
  useMeetings()
  const theme = useTheme()
  const [folded, setFolded] = useState(() => settings.get(FOLDED) !== false)
  const [found, setFound] = useState<{ last: Last | null } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [asked, setAsked] = useState(0)
  const worth = hasLastTime(roomId, meetingId)

  useEffect(() => {
    if (!worth) return
    let live = true
    setFound(null)
    setFailed(null)
    bus
      .request(
        { type: 'get-last-time', roomId, meetingId, occurrence },
        (reply) =>
          reply.type === 'last-time' &&
          reply.roomId === roomId &&
          reply.meetingId === meetingId &&
          reply.occurrence === occurrence,
        { timeout: WAIT }
      )
      .then(
        (message) =>
          live &&
          setFound({ last: message.last && typeof message.last === 'object' ? message.last : null })
      )
      .catch((err) => live && setFailed(t(err?.message || 'The room did not answer')))
    return () => {
      live = false
    }
  }, [worth, roomId, meetingId, occurrence, asked])

  if (!worth) return null
  const last = found?.last ?? null
  const when = failed
    ? t('The room did not answer')
    : !found
      ? t('Looking…')
      : !last
        ? t('none before')
        : [dateText(last.occurrence), ...counts(last)].filter(Boolean).join(' · ')

  const toggle = () => {
    setFolded(!folded)
    settings.set(FOLDED, !folded) // what this person chose, on this phone only
  }

  return (
    <View
      accessibilityLabel={t('Last time')}
      style={{
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border,
        borderRadius: 16,
        overflow: 'hidden'
      }}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Last time') + ', ' + when}
        accessibilityState={{ expanded: !folded }}
        accessibilityHint={folded ? undefined : t('Fold Last time')}
        onPress={toggle}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: 48,
          paddingHorizontal: 14,
          paddingVertical: 10,
          backgroundColor: pressed ? theme.rowPressed : 'transparent'
        })}
      >
        <T size={15} weight={700} color={theme.accent}>
          {t('Last time')}
        </T>
        <T size={13} mono muted numberOfLines={1} style={{ flex: 1 }}>
          {when}
        </T>
        <View style={{ transform: [{ rotate: folded ? '0deg' : '180deg' }] }}>
          <Icon name='chev-d' size={18} color={theme.text3} />
        </View>
      </Pressable>
      {folded ? null : (
        <ScrollView
          nestedScrollEnabled
          style={{ maxHeight: 320, borderTopWidth: 1, borderColor: theme.border }}
          contentContainerStyle={{ padding: 14, gap: 14 }}
        >
          {failed ? (
            <View style={{ gap: 10, alignItems: 'flex-start' }}>
              <T size={14} muted>
                {failed}
              </T>
              <Button label={t('Try again')} small onPress={() => setAsked(asked + 1)} />
            </View>
          ) : !found ? (
            <T size={14} muted>
              {t('Looking…')}
            </T>
          ) : !last ? (
            <T size={14} muted>
              {t('Nothing came before this one yet. It is the first.')}
            </T>
          ) : (
            <Sections roomId={roomId} last={last} agendaTitles={agendaTitles} onAdd={onAdd} />
          )}
        </ScrollView>
      )}
    </View>
  )
}

function Section({
  name,
  count,
  children
}: {
  name: string
  count?: string | number
  children: React.ReactNode
}) {
  const theme = useTheme()
  return (
    <View style={{ gap: 6 }}>
      <T size={13} weight={700} color={theme.text2} accessibilityRole='header'>
        {name}
        {count ? (
          <T size={12} mono muted>
            {' ' + count}
          </T>
        ) : null}
      </T>
      {children}
    </View>
  )
}

function Sections({
  roomId,
  last,
  agendaTitles,
  onAdd
}: {
  roomId: string
  last: Last
  agendaTitles?: () => string[]
  onAdd?: (items: { title: string; minutes?: number }[]) => void
}) {
  const theme = useTheme()
  const decisions = list(last.decisions)
  const tasks = list(last.tasks)
  let taken = new Set<string>()
  try {
    taken = new Set((agendaTitles?.() || []).map((title) => text(title, 500).trim().toLowerCase()))
  } catch {}
  const left = list(last.undiscussed).filter(
    (item) => !taken.has(text(item.title, 500).trim().toLowerCase())
  )
  const notes = last.notes && typeof last.notes === 'object' ? last.notes : {}
  const lines = list(notes.lines)
  const out = []
  if (decisions.length > 0) {
    out.push(
      <Section key='d' name={t('Decisions')} count={decisions.length}>
        {decisions.map((item, i) => (
          <T key={i} size={14} color={theme.text2}>
            {text(item.text, 500)}
          </T>
        ))}
      </Section>
    )
  }
  if (tasks.length > 0) {
    out.push(
      <Section key='t' name={t('Still open')} count={tasks.length}>
        {tasks.map((task, i) => {
          const owner =
            typeof task.owner === 'string' && KEY.test(task.owner)
              ? person(roomId, task.owner)
              : null
          const name = owner
            ? text(owner.name, 80) || '#' + text(owner.tag, 16)
            : text(task.owner, 80)
          const meta = [name, text(task.due, 40)].filter(Boolean).join(' · ')
          return (
            <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <View
                style={{
                  width: 14,
                  height: 14,
                  marginTop: 3,
                  borderRadius: 4,
                  borderWidth: 1.5,
                  borderColor: theme.borderMuted
                }}
              />
              <View style={{ flex: 1 }}>
                <T size={14} color={theme.text2}>
                  {text(task.title, 500)}
                </T>
                {meta ? (
                  <T size={12} muted>
                    {meta}
                  </T>
                ) : null}
              </View>
            </View>
          )
        })}
      </Section>
    )
  }
  if (left.length > 0) {
    out.push(
      <Section key='l' name={t('Not covered')} count={left.length}>
        {left.map((item, i) => (
          <T key={i} size={14} color={theme.text2}>
            {text(item.title, 500)}
          </T>
        ))}
        {onAdd ? (
          <Button
            label={t('Add to this agenda')}
            small
            onPress={() =>
              onAdd(left.map((item) => ({ title: text(item.title, 120), minutes: item.minutes })))
            }
            style={{ alignSelf: 'flex-start' }}
          />
        ) : null}
      </Section>
    )
  }
  if (notes.summary || lines.length > 0) {
    const total = Number(notes.total) || 0
    out.push(
      <Section
        key='n'
        name={t('From the notes')}
        count={
          total > 0 ? t('{open} of {total} to do', { open: Number(notes.open) || 0, total }) : ''
        }
      >
        {notes.summary ? (
          <>
            <T size={14} color={theme.text2}>
              {text(notes.summary, 2000)}
            </T>
            <AiNotice />
          </>
        ) : null}
        {lines.map((line, i) => {
          const mark =
            line.kind === 'check' ? (line.done ? '✓ ' : '☐ ') : line.kind === 'bullet' ? '• ' : ''
          return (
            <T key={i} size={14} weight={line.kind === 'heading' ? 700 : 400} color={theme.text2}>
              {mark + text(line.text, 500)}
            </T>
          )
        })}
      </Section>
    )
  }
  if (out.length === 0) {
    return (
      <T size={14} muted>
        {t('Nothing was written down last time.')}
      </T>
    )
  }
  return <>{out}</>
}
