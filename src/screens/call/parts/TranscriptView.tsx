import { useRef } from 'react'
import { ScrollView, View, type ScrollViewInstance } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Avatar, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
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
                {t('marked by {name}', { name: nameOf(roomId, item.mark.by) })}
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
