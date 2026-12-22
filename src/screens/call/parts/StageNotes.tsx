import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { AiNotice, Button, Icon, Strip, T } from '../../../ui'
import { t } from '../../../i18n'
import { useRoom } from '../../../store/rooms'
import * as settings from '../../../store/settings'
import { timeOf } from '../../../store/format'
import { CapyLogo } from '../../../ui/Capy'
import { Translated, useAnyTranslated } from '../../../ai/captions'
import * as session from '../state/session'
import { mediaState, toggleCamera } from '../state/callMedia'
import { callNoteIn, nameOf, recordingIn } from '../state/calls'
import { whyOf } from '../lib/connection'
import { stage } from './colors'
import { Signal } from './Signal'
import { labelOf, type Person } from './people'

const { state } = session

export function PoorNote({ people }: { people: Person[] }) {
  const theme = useTheme()
  const mine = people.find((person) => person.me)
  const other = people.find((person) => !person.me && person.quality?.level === 'poor')
  const poor = mine?.quality?.level === 'poor' ? mine : other
  if (!poor) return null
  const why = whyOf(poor.quality)
  return (
    <Strip kind='warn' style={{ marginHorizontal: 12, marginBottom: 6 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Signal level='poor' />
        <View style={{ flex: 1 }}>
          <T size={13} color={theme.warning}>
            <T size={13} weight={700} color={theme.warning}>
              {poor.me
                ? t('Your connection is poor')
                : t('{name}’s connection is poor', { name: labelOf(poor) })}
            </T>
            {why ? '. ' + why : ''}
          </T>
        </View>
        {mediaState.camera ? (
          <Button small kind='ghost' label={t('Turn off my camera')} onPress={toggleCamera} />
        ) : null}
      </View>
    </Strip>
  )
}

export function CallNote({ roomId }: { roomId: string }) {
  const theme = useTheme()
  const note = callNoteIn(roomId)
  if (!note) return null
  const recorded = recordingIn(roomId)
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginHorizontal: 16,
        marginBottom: 6
      }}
    >
      {recorded ? (
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.danger }} />
      ) : null}
      <T size={12.5} color={stage.sub} style={{ flex: 1 }}>
        {note}
      </T>
    </View>
  )
}

export function AloneNote({ roomId }: { roomId: string }) {
  const room = useRoom(roomId)
  let title: string | null = null
  let line: string
  if (!state.waiting) {
    line = t('Nobody else is in the call now. Copy the invite to bring people in.')
  } else if (state.rangOut) {
    title = t('Nobody picked up yet')
    line = t('You can stay. The room shows the call with a Join button until you hang up.')
  } else {
    title = room?.name ? t('Calling {room}…', { room: room.name }) : t('Calling the room…')
    const online = room
      ? [...room.members.values()].filter((person) => person.online && !person.me)
      : []
    if (online.length === 0) {
      line = t(
        'Nobody is connected to you right now. Whoever opens Capy while the call is on sees it.'
      )
    } else {
      const names = online.map((person) => person.name || t('Unnamed'))
      line =
        names.length <= 3
          ? t('{names} can see the call', { names: names.join(', ') })
          : t('{names} and {count} more can see the call', {
              names: names.slice(0, 2).join(', '),
              count: names.length - 2
            })
    }
  }
  return (
    <View
      style={{ paddingHorizontal: 24, paddingTop: 4, paddingBottom: 4, alignItems: 'center' }}
      accessibilityLiveRegion='polite'
    >
      {title ? (
        <T size={15} weight={700} color={stage.text} align='center'>
          {title}
        </T>
      ) : null}
      <T size={13} color={stage.sub} align='center'>
        {line}
      </T>
    </View>
  )
}

export function Captions({ roomId }: { roomId: string }) {
  const lines = [...state.captions.values()].sort((a, b) => a.at - b.at).slice(-2)
  const translated = useAnyTranslated(lines.map((line) => latest(line.text)))
  if (!session.captionsOn()) return null
  return (
    <View
      style={{ marginHorizontal: 12, marginBottom: 6, gap: 4 }}
      accessibilityLiveRegion='polite'
    >
      {lines.length === 0 ? (
        <View
          style={{
            paddingVertical: 8,
            paddingHorizontal: 12,
            borderRadius: 12,
            backgroundColor: stage.captionBg
          }}
        >
          <T size={13} color={stage.sub} align='center'>
            {t('Captions follow each sentence, a moment after it’s said')}
          </T>
        </View>
      ) : (
        lines.map((line) => (
          <View
            key={line.key}
            style={{
              paddingVertical: 8,
              paddingHorizontal: 12,
              borderRadius: 12,
              backgroundColor: stage.captionBg
            }}
          >
            <T size={14} color='#ffffff' align='center' style={{ writingDirection: 'auto' } as any}>
              {nameOf(roomId, line.key) + ': '}
              <Translated text={latest(line.text)} />
            </T>
          </View>
        ))
      )}
      {translated ? (
        <View
          style={{
            alignSelf: 'center',
            paddingVertical: 4,
            paddingHorizontal: 10,
            borderRadius: 12,
            backgroundColor: stage.captionBg
          }}
        >
          <AiNotice size={12} color={stage.sub} align='center' />
        </View>
      ) : null}
    </View>
  )
}

function latest(text: string) {
  const MAX = 140
  if (text.length <= MAX) return text
  const end = text.slice(-MAX)
  return '…' + end.slice(end.indexOf(' ') + 1)
}

export function MarkLine({
  marked,
  onDone
}: {
  marked: { kind: 'decision' | 'task'; at: number } | null
  onDone: () => void
}) {
  const theme = useTheme()
  useEffect(() => {
    if (!marked) return
    const timer = setTimeout(onDone, 6000)
    return () => clearTimeout(timer)
  }, [marked, onDone])
  const time = marked ? timeOf(marked.at) : ''
  return (
    <View
      accessibilityLiveRegion='polite'
      style={{
        height: 36,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingHorizontal: 16
      }}
    >
      {marked ? (
        <>
          <Icon name='check' size={16} color={theme.success} />
          <T size={13} color={stage.sub} numberOfLines={1} style={{ flexShrink: 1 }}>
            <T size={13} weight={700} color={stage.text}>
              {marked.kind === 'decision'
                ? t('Decision marked at {time}', { time })
                : t('Task marked at {time}', { time })}
            </T>
            {' · ' +
              (marked.kind === 'decision'
                ? t('It’s in the room’s Decisions.')
                : t('It’s in the room’s Tasks.'))}
          </T>
        </>
      ) : null}
    </View>
  )
}

export function MarkHint() {
  const theme = useTheme()
  const [seen, setSeen] = useState(() => settings.get('markHintSeen') === true)
  if (seen) return null
  return (
    <View
      accessibilityRole='summary'
      style={{
        marginHorizontal: 12,
        marginBottom: 4,
        padding: 12,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: theme.accentBorder,
        backgroundColor: stage.tile,
        flexDirection: 'row',
        gap: 10,
        alignItems: 'flex-start'
      }}
    >
      <CapyLogo size={28} />
      <T size={13.5} color={stage.text} lineHeight={19} style={{ flex: 1 }}>
        {t(
          'Decided something, or someone took a task? More → Mark a decision or Mark a task keeps this moment of the call. Only once, for your first call.'
        )}
      </T>
      <Button
        small
        label={t('Got it')}
        onPress={() => {
          settings.set('markHintSeen', true)
          setSeen(true)
        }}
      />
    </View>
  )
}
