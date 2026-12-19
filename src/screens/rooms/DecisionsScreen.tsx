// Room info → Decisions (11.8, the desktop's chat/decisions.js): what people marked as decided in the
// room's calls, meeting by meeting, searchable and narrowed to one meeting. A decision's moment opens
// its call's notes there; its meeting's title opens that meeting's minutes. Only who marked one edits
// or withdraws it (the worker checks it again). The worker groups them ('get-decisions'); filtering
// and searching are done here, on what it sent, and the log is read again when one changes.
import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, TextInput, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import * as bus from '../../worker/bus'
import {
  Avatar,
  Button,
  Icon,
  MenuCancel,
  MenuSeparator,
  Screen,
  Sheet,
  Spinner,
  T,
  TopBar
} from '../../ui'
import { useTheme } from '../../theme/theme'
import { fonts } from '../../theme/tokens'
import { t, lang } from '../../i18n'
import { getMe } from '../../store/me'
import { nameOf, useRoom, type Room } from '../../store/rooms'
import { clock } from '../call/lib/clock'
import { SheetItem } from './parts/SheetItem'
import { Glyph } from './parts/Glyph'
import { useRoomId } from './parts/roomParam'

const LATE = 20000 // ms to wait for the worker's answer before saying so

type Decision = { id: string; text?: string; by?: string; momentMs?: number }
type DecisionGroup = {
  callId: string
  title?: string
  startedAt?: number
  filter?: string
  decisions: Decision[]
}
type MeetingOption = { filter: string; title?: string; startedAt?: number; count?: number }
type Log = { groups: DecisionGroup[]; meetings: MeetingOption[] }

const records = (items: unknown): any[] =>
  Array.isArray(items) ? items.filter((item) => item && typeof item === 'object') : []

export function DecisionsScreen() {
  const room = useRoom(useRoomId())
  if (!room || room.secure) return <Screen>{null}</Screen>
  return <Decisions room={room} />
}

function Decisions({ room }: { room: Room }) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const [log, setLog] = useState<Log | null>(null)
  const [late, setLate] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [picking, setPicking] = useState(false)
  const [editing, setEditing] = useState<{ group: DecisionGroup; decision: Decision } | null>(null)
  const ask = useCallback(() => {
    setLate(false)
    bus.send({ type: 'get-decisions', roomId: room.id })
  }, [room.id])
  useEffect(() => {
    ask()
    const timer = setTimeout(() => setLate(true), LATE)
    return () => clearTimeout(timer)
  }, [ask])
  bus.useWorker(['decisions', 'decisions-changed'], (message) => {
    if (message.roomId !== room.id) return
    if (message.type === 'decisions-changed') return ask()
    setLog({
      groups: records(message.groups).map((group) => ({
        ...group,
        decisions: records(group.decisions)
      })),
      meetings: records(message.meetings)
    })
  })
  bus.useWorker('error', (message) => {
    if (message.roomId !== room.id) return
    if (message.request === 'edit-decision' || message.request === 'withdraw-decision') {
      ask()
    }
  })
  const words = fold(query).split(/\s+/).filter(Boolean)
  const groups = (log?.groups || [])
    .filter((group) => !filter || group.filter === filter)
    .map((group) => {
      const heading = fold(group.title || '')
      const decisions = group.decisions.filter((decision) => {
        const text = fold(decision.text || '') + ' ' + heading
        return words.every((word) => text.includes(word))
      })
      return { ...group, decisions }
    })
    .filter((group) => group.decisions.length > 0)
  const total = groups.reduce((sum, group) => sum + group.decisions.length, 0)
  const one = log?.meetings.find((item) => item.filter === filter)
  const open = (callId: string, tab: string, at?: number, mark?: string) =>
    navigation.navigate('call.Notes', {
      roomId: room.id,
      callId,
      tab,
      ...(at !== undefined ? { at } : {}),
      ...(mark ? { mark } : {})
    })
  return (
    <Screen>
      <TopBar
        back={t('Room info')}
        title={t('Decisions')}
        subtitle={
          log
            ? total === 1
              ? t('1 decision')
              : t('{count} decisions', { count: total })
            : room.name || ''
        }
      />
      <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: 16, marginBottom: 4 }}>
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            height: theme.android ? 48 : 40,
            borderRadius: theme.android ? 999 : 12,
            backgroundColor: theme.surface2,
            paddingHorizontal: 12
          }}
        >
          <Icon name='search' size={18} color={theme.text4} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('Search decisions…')}
            placeholderTextColor={theme.text4}
            accessibilityLabel={t('Search decisions')}
            maxLength={100}
            selectionColor={theme.accent}
            style={{
              flex: 1,
              fontFamily: fonts[400],
              fontSize: 15,
              color: theme.text,
              paddingVertical: 0
            }}
          />
        </View>
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Show decisions of')}
          disabled={!log || log.meetings.length < 2}
          onPress={() => setPicking(true)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            maxWidth: 150,
            paddingHorizontal: 12,
            borderRadius: theme.android ? 999 : 12,
            backgroundColor: theme.surface2,
            opacity: !log || log.meetings.length < 2 ? 0.5 : 1
          }}
        >
          <T size={14} weight={600} numberOfLines={1} style={{ flexShrink: 1 }}>
            {one ? meetingName(one) : t('All meetings')}
          </T>
          <Icon name='chev-d' size={16} color={theme.text3} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }}>
        {!log ? (
          late ? (
            <View style={{ alignItems: 'center', gap: 10, marginTop: 32 }}>
              <T size={14} muted>
                {t('Something went wrong. Try again.')}
              </T>
              <Button small label={t('Try again')} onPress={ask} />
            </View>
          ) : (
            <View style={{ alignItems: 'center', gap: 10, marginTop: 32 }}>
              <Spinner size={24} />
              <T size={14} muted>
                {t('Reading the decisions…')}
              </T>
            </View>
          )
        ) : groups.length === 0 ? (
          <T size={14} muted align='center' style={{ marginTop: 32 }}>
            {log.groups.length === 0
              ? t(
                  'No decisions yet. In a call, press Decision to mark a moment, with a line about what was decided.'
                )
              : t('No decisions match.')}
          </T>
        ) : (
          groups.map((group) => (
            <View key={group.callId} style={{ marginTop: 18 }}>
              <Pressable
                accessibilityRole='link'
                accessibilityHint={t('Open the notes of that meeting')}
                onPress={() => open(group.callId, 'minutes')}
                style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 4 }}
              >
                <T
                  size={15}
                  weight={700}
                  color={theme.accent}
                  numberOfLines={1}
                  style={{ flexShrink: 1 }}
                >
                  {group.title || t('Call')}
                </T>
                <T size={12} mono muted>
                  {dayAndTime(group.startedAt)}
                </T>
              </Pressable>
              {group.decisions.map((decision) => (
                <DecisionRow
                  key={decision.id}
                  room={room}
                  decision={decision}
                  onMoment={() =>
                    open(group.callId, 'transcript', decision.momentMs || 0, decision.id)
                  }
                  onMore={() => setEditing({ group, decision })}
                />
              ))}
            </View>
          ))
        )}
        <T size={12} muted style={{ marginTop: 18 }}>
          {t('Marked during calls. Only who marked one can change it.')}
        </T>
      </ScrollView>
      <Sheet visible={picking} onClose={() => setPicking(false)} scroll>
        <SheetItem
          title={t('All meetings')}
          onPress={() => {
            setFilter('')
            setPicking(false)
          }}
        />
        {(log?.meetings || []).map((item) => (
          <SheetItem
            key={item.filter}
            title={meetingName(item)}
            subtitle={String(Number(item.count) || 0)}
            onPress={() => {
              setFilter(item.filter)
              setPicking(false)
            }}
          />
        ))}
        <MenuCancel onPress={() => setPicking(false)} />
      </Sheet>
      <EditSheet room={room} editing={editing} onClose={() => setEditing(null)} />
    </Screen>
  )
}

function DecisionRow({
  room,
  decision,
  onMoment,
  onMore
}: {
  room: Room
  decision: Decision
  onMoment: () => void
  onMore: () => void
}) {
  const theme = useTheme()
  const me = getMe()
  const mine = !!me && decision.by === me.key
  const time = clock(decision.momentMs || 0)
  const member = decision.by ? room.members.get(decision.by) : undefined
  const text = String(decision.text || '')
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 10,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderColor: theme.border,
        alignItems: 'flex-start'
      }}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Open the notes at {time}', { time })}
        onPress={onMoment}
        hitSlop={8}
        style={{
          backgroundColor: theme.accentSoft,
          borderRadius: 6,
          paddingHorizontal: 6,
          paddingVertical: 2,
          marginTop: 1
        }}
      >
        <T size={12} mono color={theme.accent} style={{ fontVariant: ['tabular-nums'] }}>
          {time}
        </T>
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14.5} color={text ? theme.text : theme.text3}>
          {text || t('Decision at {time}', { time })}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <Avatar
            name={member?.name || '#'}
            look={member?.look ?? 0}
            photo={member?.photo}
            size={18}
          />
          <T size={12.5} muted>
            {mine ? t('You') : decision.by ? nameOf(room, decision.by) : ''}
          </T>
        </View>
      </View>
      {mine ? (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('More for this decision')}
          onPress={onMore}
          hitSlop={8}
          style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}
        >
          <Glyph name='more' size={20} color={theme.text3} />
        </Pressable>
      ) : null}
    </View>
  )
}

// Your own decision: change its words, or withdraw it
function EditSheet({
  room,
  editing,
  onClose
}: {
  room: Room
  editing: { group: DecisionGroup; decision: Decision } | null
  onClose: () => void
}) {
  const theme = useTheme()
  const [words, setWords] = useState<string | null>(null)
  const close = () => {
    setWords(null)
    onClose()
  }
  const save = () => {
    if (!editing || words === null) return
    const text = words.trim()
    if (text !== (editing.decision.text || '')) {
      bus.send({
        type: 'edit-decision',
        roomId: room.id,
        callId: editing.group.callId,
        id: editing.decision.id,
        text
      })
    }
    close()
  }
  return (
    <Sheet visible={!!editing} onClose={close}>
      {editing && words === null ? (
        <View>
          <SheetItem
            icon='pencil'
            title={t('Edit')}
            onPress={() => setWords(editing.decision.text || '')}
          />
          <MenuSeparator />
          <SheetItem
            icon='trash'
            danger
            title={t('Withdraw decision')}
            onPress={() => {
              bus.send({
                type: 'withdraw-decision',
                roomId: room.id,
                callId: editing.group.callId,
                id: editing.decision.id
              })
              close()
            }}
          />
          <MenuCancel onPress={close} />
        </View>
      ) : null}
      {editing && words !== null ? (
        <View style={{ gap: 12, paddingBottom: 8 }}>
          <TextInput
            value={words}
            onChangeText={(text) => setWords(text.slice(0, 300))}
            autoFocus
            placeholder={t('What was decided?')}
            placeholderTextColor={theme.text4}
            accessibilityLabel={t('Decision')}
            returnKeyType='done'
            onSubmitEditing={save}
            selectionColor={theme.accent}
            style={{
              fontFamily: fonts[400],
              fontSize: 16,
              color: theme.text,
              minHeight: 50,
              paddingHorizontal: 16,
              borderRadius: theme.android ? 8 : 14,
              borderWidth: 1,
              borderColor: theme.accent,
              backgroundColor: theme.surface
            }}
          />
          <Button kind='primary' label={t('Save')} onPress={save} />
        </View>
      ) : null}
    </Sheet>
  )
}

// A scheduled meeting by its title; a call nobody scheduled by its title or its day
function meetingName(one: MeetingOption) {
  if (typeof one.title === 'string' && one.title) return one.title
  return t('Call, {day}', { day: shortDay(one.startedAt) })
}

function fold(text: string) {
  return String(text).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

function shortDay(ms: unknown) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return ''
  return new Date(ms).toLocaleDateString(lang, { month: 'short', day: 'numeric' })
}

function dayAndTime(ms: unknown) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return ''
  return (
    shortDay(ms) +
    ' · ' +
    new Date(ms).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' })
  )
}
