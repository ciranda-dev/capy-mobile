import { useEffect, useRef, useState } from 'react'
import { FlatList, Pressable, TextInput, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import * as bus from '../../worker/bus'
import { Icon, Screen, Segmented, T, TopBar } from '../../ui'
import { useTheme } from '../../theme/theme'
import { fonts } from '../../theme/tokens'
import { t, lang } from '../../i18n'
import { shortWhen } from '../../store/format'
import { nameOf, useRoom, type Room } from '../../store/rooms'
import { clock } from '../call/lib/clock'
import { usePref } from '../settings/prefs'
import { useSharing } from '../../store/sharing'
import { backLabel } from './actions'
import { Hidden } from './parts/Hidden'
import { AskCard } from './parts/AskCard'
import { useRoomId } from './parts/roomParam'

const SEARCH_DELAY = 150

type Kind = 'all' | 'messages' | 'calls' | 'decisions'
type Hit = {
  id: string
  kind: 'message' | 'segment' | 'minutes' | 'decision'
  ts: string
  who: string
  text: string
  ranges: [number, number][]
  open: () => void
}

const FIELDS: Record<string, () => string> = {
  title: () => t('Title'),
  summary: () => t('Summary'),
  topic: () => t('Topic'),
  decision: () => t('Decision'),
  task: () => t('Action item'),
  question: () => t('Open question'),
  step: () => t('Next step')
}

export function SearchScreen() {
  const room = useRoom(useRoomId())
  if (!room || room.secure) return <Screen>{null}</Screen>
  return <Search room={room} />
}

function Search({ room }: { room: Room }) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const sharing = useSharing()
  const hidden = usePref('privacyScreen') || sharing
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<Kind>('all')
  const [found, setFound] = useState<{ query: string; hits: Hit[] } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef('')
  useEffect(() => {
    const words = query.trim()
    latest.current = words
    if (timer.current) clearTimeout(timer.current)
    if (!words) {
      setFound(null)
      return
    }
    timer.current = setTimeout(
      () => bus.send({ type: 'search', roomId: room.id, query: words }),
      SEARCH_DELAY
    )
  }, [query, room.id])
  bus.useWorker('search-results', (message) => {
    if (message.roomId !== room.id || message.query !== latest.current) return
    setFound({ query: message.query, hits: hitsOf(room, message, navigation) })
  })
  const hits = (found?.hits || []).filter(
    (hit) =>
      kind === 'all' ||
      (kind === 'messages' && hit.kind === 'message') ||
      (kind === 'calls' && (hit.kind === 'segment' || hit.kind === 'minutes')) ||
      (kind === 'decisions' && hit.kind === 'decision')
  )
  return (
    <Screen>
      <TopBar back={backLabel(room.name)} title={t('Search')} />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: 50,
          marginHorizontal: 16,
          marginTop: 4,
          paddingHorizontal: 16,
          borderRadius: theme.android ? 8 : 14,
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: query ? theme.accent : theme.borderStrong
        }}
      >
        <Icon name='search' size={18} color={theme.text4} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          autoFocus
          placeholder={t('Search the messages and calls')}
          placeholderTextColor={theme.text4}
          accessibilityLabel={t('Search')}
          returnKeyType='search'
          autoCorrect={false}
          selectionColor={theme.accent}
          style={{
            flex: 1,
            fontFamily: fonts[400],
            fontSize: 16,
            color: theme.text,
            paddingVertical: 10
          }}
        />
        {query ? (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Clear')}
            onPress={() => setQuery('')}
            hitSlop={10}
            style={{
              width: 28,
              height: 28,
              borderRadius: theme.android ? 14 : 8,
              backgroundColor: theme.surface2,
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Icon name='x' size={14} color={theme.text3} />
          </Pressable>
        ) : null}
      </View>
      <Segmented
        value={kind}
        onChange={(value) => setKind(value as Kind)}
        style={{ marginTop: 10 }}
        options={[
          { value: 'all', label: t('All') },
          { value: 'messages', label: t('Messages') },
          { value: 'calls', label: t('Calls') },
          { value: 'decisions', label: t('Decisions') }
        ]}
      />
      <AskCard room={room} query={query} />
      <FlatList
        data={hits}
        keyExtractor={(hit) => hit.id}
        keyboardShouldPersistTaps='handled'
        keyboardDismissMode='on-drag'
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32 }}
        ListHeaderComponent={
          found ? (
            <T size={13} muted style={{ marginBottom: 4 }} accessibilityLiveRegion='polite'>
              {hits.length === 0
                ? t('No results for “{query}”', { query: found.query })
                : hits.length === 1
                  ? t('1 result')
                  : t('{count} results', { count: hits.length })}
            </T>
          ) : (
            <T size={14} muted align='center' style={{ marginTop: 24 }}>
              {t('Find anything said or decided here')}
            </T>
          )
        }
        renderItem={({ item: hit }) => (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={[hit.who, hidden ? '' : hit.text, hit.ts]
              .filter(Boolean)
              .join(', ')}
            onPress={hit.open}
            style={({ pressed }) => ({
              flexDirection: 'row',
              gap: 10,
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderColor: theme.border,
              backgroundColor: pressed ? theme.rowPressed : 'transparent'
            })}
          >
            <View
              style={{
                alignSelf: 'flex-start',
                backgroundColor: theme.accentSoft,
                borderRadius: 6,
                paddingHorizontal: 6,
                paddingVertical: 2
              }}
            >
              <T size={12} mono color={theme.accent} style={{ fontVariant: ['tabular-nums'] }}>
                {hit.ts}
              </T>
            </View>
            <Hidden on={hidden} style={{ flex: 1, minWidth: 0 }}>
              <T size={14.5} lineHeight={20}>
                <T size={14.5} weight={700}>
                  {hit.who + ' '}
                </T>
                <Marked text={hit.text} ranges={hit.ranges} />
              </T>
            </Hidden>
          </Pressable>
        )}
      />
    </Screen>
  )
}

function Marked({ text, ranges }: { text: string; ranges: [number, number][] }) {
  const theme = useTheme()
  const merged: [number, number][] = []
  for (const [from, to] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1]
    if (last && from <= last[1]) last[1] = Math.max(last[1], to)
    else merged.push([from, to])
  }
  const parts: { text: string; mark: boolean }[] = []
  let at = 0
  for (const [from, to] of merged) {
    if (from < at || to > text.length) continue
    parts.push(
      { text: text.slice(at, from), mark: false },
      { text: text.slice(from, to), mark: true }
    )
    at = to
  }
  parts.push({ text: text.slice(at), mark: false })
  return (
    <>
      {parts.map((part, i) =>
        part.mark ? (
          <T key={i} size={14.5} color={theme.accent} style={{ backgroundColor: theme.accentSoft }}>
            {part.text}
          </T>
        ) : (
          part.text
        )
      )}
    </>
  )
}

function hitsOf(room: Room, message: bus.Message, navigation: any): Hit[] {
  const records = (list: unknown): any[] =>
    Array.isArray(list) ? list.filter((item) => item && typeof item === 'object') : []
  const rangesOf = (list: unknown): [number, number][] =>
    Array.isArray(list)
      ? list.filter(
          (range): range is [number, number] =>
            Array.isArray(range) && Number.isFinite(range[0]) && Number.isFinite(range[1])
        )
      : []
  const hits: Hit[] = []
  for (const call of records(message.calls)) {
    const title = typeof call.title === 'string' && call.title ? call.title : t('Call')
    records(call.hits).forEach((hit, i) => {
      const text = typeof hit.text === 'string' ? hit.text : ''
      const kind = hit.kind === 'minutes' || hit.kind === 'decision' ? hit.kind : 'segment'
      const label =
        kind === 'minutes'
          ? (FIELDS[hit.field]?.() ?? t('Minutes'))
          : kind === 'decision'
            ? t('Decision')
            : nameOf(room, String(hit.key || ''))
      hits.push({
        id: call.callId + ':' + i,
        kind,
        ts: kind === 'minutes' ? shortDay(call.startedAt) : clock(hit.startMs),
        who: title + ' · ' + label,
        text,
        ranges: rangesOf(hit.ranges),
        open: () =>
          navigation.navigate(
            'call.Notes',
            kind === 'minutes'
              ? { roomId: room.id, callId: call.callId, tab: 'minutes' }
              : {
                  roomId: room.id,
                  callId: call.callId,
                  tab: 'transcript',
                  at: Number(hit.startMs) || 0,
                  ...(kind === 'decision' && hit.id ? { mark: hit.id } : {})
                }
          )
      })
    })
  }
  for (const found of records(message.messages)) {
    hits.push({
      id: 'm:' + found.id,
      kind: 'message',
      ts: shortWhen(found.at),
      who: nameOf(room, String(found.from || '')),
      text: typeof found.text === 'string' ? found.text : '',
      ranges: rangesOf(found.ranges),
      open: () => navigation.navigate('chat.Chat', { roomId: room.id, messageId: found.id })
    })
  }
  return hits
}

function shortDay(ms: unknown) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return ''
  return new Date(ms).toLocaleDateString(lang, { month: 'short', day: 'numeric' })
}
