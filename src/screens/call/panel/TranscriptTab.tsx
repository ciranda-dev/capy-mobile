// C6: the call's transcript so far (desktop call.js renderTranscript and the notes' transcriptView):
// each person's own device transcribes only their own voice, so each line is labelled by who said
// it without guessing. A stretch someone's detector heard but nobody transcribed says how long they
// spoke; the decisions and tasks marked in the call sit among the lines at their moment (marked
// from the bar's More, which stays under the panel; 0.0.3 item 13).
import { useEffect, useRef } from 'react'
import { ScrollView, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Icon, Strip, T } from '../../../ui'
import { t } from '../../../i18n'
import * as session from '../state/session'
import { nameOf, who } from '../state/calls'
import { get as pref } from '../../settings/prefs'
import { clock } from '../lib/clock'

const { state } = session
type Segment = session.Segment
type Mark = session.Mark

type Row = { kind: 'line'; segment: Segment } | { kind: 'mark'; mark: Mark }

const SHOWN = 80 // the latest lines the tab holds, as the desktop's

export function TranscriptTab({ roomId }: { roomId: string }) {
  const theme = useTheme()
  const scroller = useRef<ScrollView>(null)
  const segments = state.live.segments.slice(-SHOWN)
  const marks = state.live.marks
  const rows: Row[] = []
  let next = 0
  for (const segment of segments) {
    while (next < marks.length && marks[next].momentMs <= segment.startMs) {
      rows.push({ kind: 'mark', mark: marks[next++] })
    }
    rows.push({ kind: 'line', segment })
  }
  while (next < marks.length) rows.push({ kind: 'mark', mark: marks[next++] })
  const me = who(roomId, '')
  const myKey = me.key
  const transcribers = [
    ...new Set(
      segments
        .filter((segment) => segment.text && segment.key !== myKey)
        .map((segment) => segment.key)
    )
  ].map((key) => nameOf(roomId, key))
  const mine = pref('transcribe') === true
  useEffect(() => {
    scroller.current?.scrollToEnd({ animated: false })
  }, [rows.length])
  return (
    <View style={{ flex: 1 }}>
      <Strip kind='accent' icon='ai' style={{ marginHorizontal: 0, marginBottom: 8 }}>
        <T size={13} color={theme.accent}>
          {transcriberLine(transcribers, mine)}
        </T>
      </Strip>
      <ScrollView ref={scroller} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 8 }}>
        {rows.length === 0 ? (
          <T size={14} muted style={{ paddingVertical: 12 }}>
            {t('What people say shows up here a moment after they say it.')}
          </T>
        ) : (
          rows.map((row, i) =>
            row.kind === 'mark' ? (
              <MarkRow key={'m' + row.mark.id} roomId={roomId} mark={row.mark} />
            ) : (
              <Line
                key={row.segment.key + row.segment.startMs + ':' + i}
                roomId={roomId}
                segment={row.segment}
                last={i === rows.length - 1}
              />
            )
          )
        )}
      </ScrollView>
    </View>
  )
}

// Who transcribes in this call, as far as their lines say, and whether this phone does
function transcriberLine(names: string[], mine: boolean) {
  if (mine) return t('Your voice is transcribed on this phone.')
  if (names.length === 0) {
    return t(
      'Nobody’s voice is transcribed yet. Yours isn’t transcribed from this phone unless you turn it on in the lobby.'
    )
  }
  const who =
    names.length === 1
      ? names[0]
      : names.length === 2
        ? t('{first} and {second}', { first: names[0], second: names[1] })
        : t('{names} and {count} more', {
            names: names.slice(0, 2).join(', '),
            count: names.length - 2
          })
  return t(
    '{names} transcribe their voices. Yours isn’t transcribed from this phone unless you turn it on in the lobby.',
    { names: who }
  )
}

function Line({ roomId, segment, last }: { roomId: string; segment: Segment; last: boolean }) {
  const theme = useTheme()
  const person = who(roomId, segment.key)
  const name = person.name || '#' + person.tag
  const color = theme.lookText[((person.look % 5) + 5) % 5]
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 10,
        paddingVertical: 8,
        borderBottomWidth: last ? 0 : 1,
        borderColor: theme.border
      }}
      accessible
      accessibilityLabel={
        name + ', ' + clock(segment.startMs) + ', ' + (segment.text || t('not transcribed'))
      }
    >
      <Stamp text={clock(segment.startMs)} />
      <T size={14.5} style={{ flex: 1, writingDirection: 'auto' } as any}>
        <T size={14.5} weight={700} color={color}>
          {(person.me ? t('{name} (you)', { name }) : name) + ' '}
        </T>
        {segment.text ? (
          segment.text
        ) : (
          <T size={14.5} muted>
            {t('spoke for {time} · not transcribed', {
              time: clock(segment.endMs - segment.startMs)
            })}
          </T>
        )}
      </T>
    </View>
  )
}

function MarkRow({ roomId, mark }: { roomId: string; mark: Mark }) {
  const theme = useTheme()
  const decision = mark.kind === 'decision'
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 10,
        padding: 8,
        marginHorizontal: -8,
        borderRadius: 10,
        backgroundColor: theme.accentSoft,
        alignItems: 'center'
      }}
      accessible
      accessibilityLabel={
        (decision ? t('Decision') : t('Task')) + ', ' + clock(mark.momentMs) + ', ' + mark.text
      }
    >
      <View
        style={{
          paddingVertical: 4,
          paddingHorizontal: 6,
          borderRadius: 6,
          backgroundColor: theme.accent
        }}
      >
        <Icon name={decision ? 'flag' : 'tasks'} size={12} color={theme.onAccent} />
      </View>
      <T size={14.5} style={{ flex: 1 }}>
        <T size={14.5} weight={700}>
          {(decision ? t('Decision') : t('Task')) + ' '}
        </T>
        {mark.text}
        <T size={12} muted>
          {' · ' + nameOf(roomId, mark.by)}
        </T>
      </T>
    </View>
  )
}

export function Stamp({ text }: { text: string }) {
  const theme = useTheme()
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        paddingVertical: 2,
        paddingHorizontal: 6,
        borderRadius: 6,
        backgroundColor: theme.accentSoft
      }}
    >
      <T size={12} mono color={theme.accent}>
        {text}
      </T>
    </View>
  )
}
