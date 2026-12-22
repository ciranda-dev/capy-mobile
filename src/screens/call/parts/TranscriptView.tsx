import { useRef, useState } from 'react'
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Avatar, Button, ButtonRow, Icon, IconButton, Input, Sheet, T } from '../../../ui'
import { t } from '../../../i18n'
import * as bus from '../../../worker/bus'
import { getMe } from '../../../store/me'
import { TEXT, measure } from '../../../lib/limits'
import { nameOf, who } from '../state/calls'
import { clock } from '../lib/clock'
import { isObject, listOf, textOf } from '../lib/safe'

export function TranscriptView({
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
  const scroller = useRef<ScrollViewInstance>(null)
  const [editing, setEditing] = useState<any[] | null>(null)
  const [renaming, setRenaming] = useState<any | null>(null)
  const me = getMe()?.key
  const callId = String(notes.callId || '')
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
      last.voice !== segment.voice ||
      segment.startMs - last.endMs > 1500 ||
      current?.kind !== 'turn'
    ) {
      items.push({ kind: 'turn', key: segment.key, startMs: segment.startMs, lines: [segment] })
    } else current.lines.push(segment)
    last = segment
  }
  while (next < marks.length) items.push({ kind: 'mark', mark: marks[next++] })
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
          key={
            item.kind === 'mark' ? 'mark-' + item.mark.id : 'turn-' + item.key + '-' + item.startMs
          }
          onLayout={(event) => {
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
                name={
                  item.mark.kind === 'decision'
                    ? 'flag'
                    : item.mark.kind === 'question'
                      ? 'help'
                      : 'tasks'
                }
                size={16}
                color={theme.accent}
              />
              <T size={13} weight={700}>
                {item.mark.kind === 'decision'
                  ? t('Decision')
                  : item.mark.kind === 'question'
                    ? t('Question answered')
                    : t('Task')}
              </T>
              <T size={12} mono muted>
                {clock(item.mark.momentMs)}
              </T>
              <T size={12} muted style={{ flex: 1 }} numberOfLines={1}>
                {item.mark.kind !== 'question'
                  ? t('marked by {name}', { name: nameOf(roomId, item.mark.by) })
                  : item.mark.by
                    ? t('asked by {name}', { name: nameOf(roomId, item.mark.by) })
                    : t('asked anonymously')}
              </T>
            </View>
          ) : (
            <TurnView
              roomId={roomId}
              turn={item}
              onEdit={
                me &&
                notes.mayEdit === true &&
                (item.key === me || notes.mayCorrect === true) &&
                item.lines.some((line) => line.text)
                  ? () => setEditing(item.lines.filter((line) => line.text))
                  : null
              }
              onRename={setRenaming}
            />
          )}
          {item.kind === 'mark' && item.mark.text ? (
            <T size={14.5} style={{ marginStart: 24, marginBottom: 6 }}>
              {textOf(item.mark.text, 300)}
            </T>
          ) : null}
        </View>
      ))}
      <EditSheet roomId={roomId} callId={callId} lines={editing} onClose={() => setEditing(null)} />
      <RenameSheet
        roomId={roomId}
        callId={callId}
        segment={renaming}
        onClose={() => setRenaming(null)}
      />
    </ScrollView>
  )
}

function TurnView({
  roomId,
  turn,
  onEdit,
  onRename
}: {
  roomId: string
  turn: { key: string; startMs: number; lines: any[] }
  onEdit: (() => void) | null
  onRename: (segment: any) => void
}) {
  const theme = useTheme()
  const [heard, setHeard] = useState<number | null>(null)
  const first = turn.lines[0]
  const voiced = !!first?.voice && typeof first.name === 'string'
  const renames = voiced && !!onEdit
  const person = voiced
    ? { ...who(roomId, turn.key), name: first.name, look: first.voice, photo: null, me: false }
    : who(roomId, turn.key)
  const name = person.name || '#' + person.tag
  const original = heard === null ? null : turn.lines[heard]?.original
  return (
    <View style={{ paddingVertical: 8, borderBottomWidth: 1, borderColor: theme.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <Avatar
          name={person.name || person.tag}
          look={person.look}
          photo={person.photo}
          size={24}
        />
        <Pressable
          disabled={!renames}
          onPress={() => onRename(first)}
          accessibilityRole={renames ? 'button' : undefined}
          accessibilityLabel={renames ? t('Rename {name}', { name }) : undefined}
        >
          <T size={13.5} weight={700} color={theme.lookText[((person.look % 5) + 5) % 5]}>
            {person.me ? t('{name} (you)', { name }) : name}
          </T>
        </Pressable>
        {voiced ? (
          <T size={12} muted>
            {t('at {name}’s computer', { name: nameOf(roomId, turn.key) })}
          </T>
        ) : null}
        <T size={12} mono muted style={{ flex: 1 }}>
          {clock(turn.startMs)}
        </T>
        {onEdit ? (
          <IconButton name='pencil' size={32} label={t('Correct these lines')} onPress={onEdit} />
        ) : null}
      </View>
      <T size={14.5} selectable style={{ writingDirection: 'auto' } as any}>
        {turn.lines.map((segment, i) =>
          segment.text ? (
            <T key={i} size={14.5}>
              {textOf(segment.text, 4000) + ' '}
              {segment.original !== undefined ? (
                <T
                  size={12}
                  muted
                  accessibilityRole='button'
                  accessibilityState={{ expanded: heard === i }}
                  accessibilityLabel={t('Corrected by {name}. Show what was heard', {
                    name: nameOf(roomId, segment.editedBy)
                  })}
                  onPress={() => setHeard(heard === i ? null : i)}
                >
                  {t('edited|line') + ' '}
                </T>
              ) : null}
            </T>
          ) : (
            <T key={i} size={14.5} muted>
              {t('(not transcribed)') + ' '}
            </T>
          )
        )}
      </T>
      {original ? (
        <T
          size={13}
          muted
          style={{ marginTop: 4, paddingStart: 10, borderStartWidth: 2, borderColor: theme.border }}
        >
          {t('Heard: {text}', { text: textOf(original, 4000) })}
        </T>
      ) : null}
    </View>
  )
}

function EditSheet({
  roomId,
  callId,
  lines,
  onClose
}: {
  roomId: string
  callId: string
  lines: any[] | null
  onClose: () => void
}) {
  const theme = useTheme()
  const [texts, setTexts] = useState<Record<number, string>>({})
  const saved = useRef(new Set<number>())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const close = () => {
    if (busy) return
    setTexts({})
    setError('')
    saved.current.clear()
    onClose()
  }
  const save = async () => {
    if (busy || !lines) return
    const changed = Object.entries(texts)
      .map(([i, typed]) => ({ i: Number(i), text: typed.replace(/\s+/g, ' ').trim() }))
      .filter(({ i, text }) => !saved.current.has(i) && text !== lines[i].text)
    if (changed.some(({ text }) => !text)) {
      setError(t('A line can’t be empty'))
      return
    }
    if (changed.some(({ text }) => measure(text, TEXT.lineEdit).over > 0)) return
    setBusy(true)
    setError('')
    try {
      for (const { i, text } of changed) {
        const line = lines[i]
        await bus.request(
          { type: 'edit-line', roomId, callId, speaker: line.key, startMs: line.startMs, text },
          (reply) => reply.type === 'line-edited' && reply.callId === callId
        )
        saved.current.add(i)
      }
      setBusy(false)
      setTexts({})
      saved.current.clear()
      onClose()
    } catch (err: any) {
      setError(
        t("Couldn't save the correction: {error}", {
          error: t(String(err?.message || 'Something went wrong. Try again.'))
        })
      )
      setBusy(false)
    }
  }
  return (
    <Sheet visible={!!lines} onClose={close} scrimCloses={!busy} scroll>
      <View style={{ paddingHorizontal: 4, paddingBottom: 8, gap: 10 }}>
        <T size={20} weight={700} accessibilityRole='header'>
          {t('Correct these lines')}
        </T>
        {(lines || []).map((line, i) => (
          <Input
            key={line.startMs}
            multiline
            value={texts[i] ?? line.text}
            onChangeText={(text) => setTexts({ ...texts, [i]: text })}
            limit={TEXT.lineEdit}
            accessibilityLabel={t('Line at {time}', { time: clock(line.startMs) })}
          />
        ))}
        {error ? (
          <T size={13} color={theme.danger}>
            {error}
          </T>
        ) : null}
        <ButtonRow>
          <Button label={t('Cancel')} kind='quiet' onPress={close} />
          <Button label={t('Save')} kind='primary' busy={busy} onPress={save} />
        </ButtonRow>
      </View>
    </Sheet>
  )
}

function RenameSheet({
  roomId,
  callId,
  segment,
  onClose
}: {
  roomId: string
  callId: string
  segment: any | null
  onClose: () => void
}) {
  const theme = useTheme()
  const [name, setName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const value = name ?? segment?.name ?? ''
  const ok = !!value.trim() && measure(value.trim(), TEXT.speakerName).over === 0
  const close = () => {
    if (busy) return
    setName(null)
    setError('')
    onClose()
  }
  const save = async () => {
    const next = value.trim()
    if (busy || !ok) return
    if (!segment || next === segment.name) return close()
    setBusy(true)
    setError('')
    try {
      await bus.request(
        {
          type: 'name-speaker',
          roomId,
          callId,
          speaker: segment.key,
          voice: segment.voice,
          name: next
        },
        (reply) => reply.type === 'speaker-named' && reply.callId === callId
      )
      setBusy(false)
      setName(null)
      onClose()
    } catch (err: any) {
      setError(
        t("Couldn't rename the voice: {error}", {
          error: t(String(err?.message || 'Something went wrong. Try again.'))
        })
      )
      setBusy(false)
    }
  }
  return (
    <Sheet visible={!!segment} onClose={close} scrimCloses={!busy}>
      <View style={{ paddingHorizontal: 4, paddingBottom: 8, gap: 10 }}>
        <T size={20} weight={700} accessibilityRole='header'>
          {t('Rename this voice')}
        </T>
        <Input
          value={value}
          onChangeText={setName}
          limit={TEXT.speakerName}
          autoFocus
          returnKeyType='done'
          onSubmitEditing={save}
          accessibilityLabel={t('New name for {name}', { name: segment?.name || '' })}
        />
        {error ? (
          <T size={13} color={theme.danger}>
            {error}
          </T>
        ) : null}
        <ButtonRow>
          <Button label={t('Cancel')} kind='quiet' onPress={close} />
          <Button label={t('Save')} kind='primary' busy={busy} disabled={!ok} onPress={save} />
        </ButtonRow>
      </View>
    </Sheet>
  )
}
