// The Agenda tab (8.1, desktop call/agenda.js): the item on now counting down its own minutes (green,
// then amber once it runs over them, and the words say so), Done to move to the next, the one
// before, the whole list to check off, an item added on the fly; above them "Last time" (11.19,
// the meetings area's card), the round (11.6, folded until opened or running) and a standup's
// check-in answers (11.5). Nobody runs it: anyone moves it. 11.15: an item over its minutes says so
// to everyone, with a Move on vote that needs more than half of the people in the call.
import { useState } from 'react'
import { Pressable, ScrollView, TextInput, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { Avatar, Button, Eyebrow, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { nextToEdit, putOnNext, scheduleNext, weekAfter } from '../lib/next'
import { LastTime, hasLastTime, CheckinReader } from '../../meetings'
import * as agenda from '../state/agenda'
import { callIdOf, who, peopleIn } from '../state/calls'
import {
  timerOf,
  itemTime,
  ended,
  undiscussed,
  moved,
  completed,
  ending,
  added,
  nextUndone,
  toggled,
  newItemId,
  type Agenda,
  type AgendaItem,
  type Timer
} from '../lib/agendaModel'
import { clock } from '../lib/clock'
import { RoundCard } from './RoundCard'

const DOTS = 8

export function AgendaTab({ roomId }: { roomId: string }) {
  const theme = useTheme()
  agenda.signal.use()
  const callId = callIdOf(roomId)
  if (!callId) {
    return (
      <T size={14} muted>
        {t('The call is still starting…')}
      </T>
    )
  }
  const state = agenda.agendaOf(callId)
  const plan = state?.agenda || null
  const meeting = state?.meeting || null
  const has = !!plan && plan.items.length > 0
  const save = (next: Agenda | null) => {
    if (!next) return
    agenda.ensure(roomId, callId)
    agenda.save(callId, next)
  }
  const now = agenda.nowOf(callId)
  const approx = agenda.approximate(callId)
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: 24, gap: 12 }}
      keyboardShouldPersistTaps='handled'
    >
      <View>
        <T size={18} weight={700} accessibilityRole='header'>
          {meeting?.title || t('Agenda')}
        </T>
        <T size={12} muted>
          {plan
            ? t('{done} of {total} done · {minutes} min planned', {
                done: plan.items.filter((item) => item.done).length,
                total: plan.items.length,
                minutes: plan.items.reduce((sum, item) => sum + item.minutes, 0)
              })
            : t('what this call is about, item by item')}
        </T>
      </View>
      {meeting && hasLastTime(roomId, meeting.id) ? (
        <LastTime
          roomId={roomId}
          meetingId={meeting.id}
          occurrence={meeting.date}
          agendaTitles={() => (plan?.items || []).map((item) => item.title)}
          onAdd={(items) => {
            let next: Agenda | null = plan
            const taken = new Set(
              (plan?.items || []).map((item) => item.title.trim().toLowerCase())
            )
            for (const item of items) {
              const title = String(item.title || '').slice(0, 300)
              if (!title.trim() || taken.has(title.trim().toLowerCase())) continue
              const grown = added(next, {
                id: newItemId(),
                title,
                minutes: Number(item.minutes) || 5,
                owner: null,
                notes: '',
                done: false,
                spent: 0
              })
              if (grown) next = grown
            }
            if (next && next !== plan) save(next)
          }}
        />
      ) : null}
      <Fold label={t('Round')} openFirst={!has}>
        <RoundCard roomId={roomId} meeting={meeting} />
      </Fold>
      {meeting?.template === 'standup' ? (
        <CheckinReader roomId={roomId} meetingId={meeting.id} occurrence={meeting.date} />
      ) : null}
      {has && plan ? (
        <>
          <Current
            roomId={roomId}
            callId={callId}
            plan={plan}
            now={now}
            approx={approx}
            save={save}
          />
          <View style={{ gap: 2 }}>
            {plan.items.map((item, i) => (
              <ItemRow
                key={item.id || i}
                item={item}
                current={i === plan.current}
                time={paint(itemTime(plan, i, now), item, i === plan.current && approx)}
                onCheck={() =>
                  save(
                    !item.done && i === plan.current ? completed(plan, i, now) : toggled(plan, i)
                  )
                }
                onTalk={() => {
                  if (i !== plan.current) save(moved(plan, i, now))
                }}
              />
            ))}
          </View>
          {ended(plan) && undiscussed(plan).length > 0 ? (
            <Left roomId={roomId} plan={plan} meeting={meeting} />
          ) : null}
        </>
      ) : (
        <T size={14} muted>
          {t('No agenda yet. Add what to talk about.')}
        </T>
      )}
      <Adder
        onAdd={(title) =>
          save(
            added(plan, {
              id: newItemId(),
              title,
              minutes: 5,
              owner: null,
              notes: '',
              done: false,
              spent: 0
            })
          )
        }
      />
    </ScrollView>
  )
}

// A card of the call's behind a summary row (S4): closed until it is opened, open by itself when
// the call has no agenda to show
function Fold({
  label,
  openFirst,
  children
}: {
  label: string
  openFirst: boolean
  children: React.ReactNode
}) {
  const theme = useTheme()
  const [open, setOpen] = useState(openFirst)
  return (
    <View
      style={{
        borderRadius: 14,
        borderWidth: 1,
        borderColor: theme.border,
        backgroundColor: theme.surface,
        overflow: 'hidden'
      }}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          minHeight: 44,
          paddingHorizontal: 12
        }}
      >
        <T size={15} weight={600} style={{ flex: 1 }}>
          {label}
        </T>
        <Icon name={open ? 'chev-d' : 'chev-r'} size={18} color={theme.text3} />
      </Pressable>
      {open ? <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>{children}</View> : null}
    </View>
  )
}

function Current({
  roomId,
  callId,
  plan,
  now,
  approx,
  save
}: {
  roomId: string
  callId: string
  plan: Agenda
  now: number
  approx: boolean
  save: (next: Agenda | null) => void
}) {
  const theme = useTheme()
  const box = {
    padding: 14,
    borderRadius: 18,
    backgroundColor: theme.surfaceRaised,
    borderWidth: 1,
    borderColor: theme.accentBorder,
    gap: 8
  }
  if (plan.current < 0) {
    const first = plan.items.findIndex((item) => !item.done)
    if (ended(plan)) {
      const left = undiscussed(plan).length
      return (
        <View style={box}>
          <Eyebrow>{t('AGENDA ENDED')}</Eyebrow>
          <T size={17} weight={700}>
            {left > 0
              ? t('{done} of {total} covered', {
                  done: plan.items.filter((item) => item.done).length,
                  total: plan.items.length
                })
              : t('Everything on the agenda was covered')}
          </T>
          {first !== -1 ? (
            <Button
              small
              icon='play'
              label={t('Pick it up again')}
              onPress={() => save(moved(plan, first, now))}
              style={{ alignSelf: 'flex-start' }}
            />
          ) : null}
        </View>
      )
    }
    return (
      <View style={box}>
        <Eyebrow>{t('NOT STARTED')}</Eyebrow>
        <T size={17} weight={700}>
          {plan.items[first === -1 ? 0 : first].title}
        </T>
        <Button
          kind='primary'
          icon='play'
          label={t('Start the agenda')}
          onPress={() => save(moved(plan, first === -1 ? 0 : first, now))}
        />
      </View>
    )
  }
  const item = plan.items[plan.current]
  const timer = timerOf(plan, now) as Timer
  const owner = item.owner ? who(roomId, item.owner) : null
  const last = nextUndone(plan, plan.current) === -1
  const tally = agenda.tally(callId)
  const voted = agenda.myVote(callId)
  const width = timer.planned
    ? Math.min(100, Math.max(0, (timer.elapsed / timer.planned) * 100))
    : 0
  return (
    <View style={[box, timer.over ? { borderColor: theme.warning } : null]}>
      <Eyebrow>
        {t('NOW · {current} OF {total}', { current: plan.current + 1, total: plan.items.length })}
      </Eyebrow>
      <T size={17} weight={700}>
        {item.title}
      </T>
      {owner ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Avatar name={owner.name || owner.tag} look={owner.look} photo={owner.photo} size={20} />
          <T size={13} muted>
            {owner.me
              ? t('You lead it')
              : t('{name} leads it', { name: owner.name || '#' + owner.tag })}
          </T>
        </View>
      ) : null}
      {item.notes ? (
        <T size={13} color={theme.text2}>
          {item.notes}
        </T>
      ) : null}
      {/* the warning and its vote keep the quiet line's place, so nothing moves when it runs over */}
      <View style={{ minHeight: 64, justifyContent: 'center' }}>
        {timer.over ? (
          <View style={{ gap: 6 }} accessibilityLiveRegion='polite'>
            <T size={13} weight={700} color={theme.warning}>
              {overText(timer)}
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Button
                small
                icon={voted ? 'check' : 'chev-r'}
                kind={voted ? 'primary' : 'default'}
                label={t('Move on')}
                onPress={() => agenda.vote(callId)}
              />
              <View style={{ flexDirection: 'row', gap: 3 }} accessibilityElementsHidden>
                {Array.from({ length: Math.min(tally.total, DOTS) }, (_, i) => (
                  <View
                    key={i}
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 4,
                      backgroundColor: i < tally.voters.length ? theme.accent : theme.borderMuted
                    }}
                  />
                ))}
              </View>
              <T size={12} mono muted>
                {t('{votes} of {needed} needed', {
                  votes: tally.voters.length,
                  needed: tally.needed
                })}
              </T>
            </View>
          </View>
        ) : (
          <T size={13} muted>
            {timer.planned > 0
              ? t('{minutes} min planned. If it runs over, anyone can ask to move on.', {
                  minutes: item.minutes
                })
              : t('No time set for this item.')}
          </T>
        )}
      </View>
      <View
        style={{ height: 6, borderRadius: 3, backgroundColor: theme.surface2, overflow: 'hidden' }}
      >
        <View
          style={{
            width: `${width}%`,
            height: 6,
            backgroundColor: timer.over ? theme.warning : theme.success
          }}
        />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T
          size={15}
          mono
          weight={600}
          color={timer.over ? theme.warning : theme.success}
          style={{ flex: 1 }}
          accessibilityRole='timer'
        >
          {timerText(timer, approx)}
        </T>
        <Button
          small
          icon='chev-l'
          label=''
          accessibilityLabel={t('Previous item')}
          disabled={plan.current === 0}
          onPress={() => save(moved(plan, plan.current - 1, now))}
        />
        <Button
          small
          kind='primary'
          icon='check'
          label={last ? t('Done · finish') : t('Done · next')}
          onPress={() => save(completed(plan, plan.current, now))}
        />
      </View>
      {plan.items.some((entry, i) => !entry.done && i !== plan.current) ? (
        <Pressable
          accessibilityRole='button'
          onPress={() => save(ending(plan, now))}
          hitSlop={8}
          style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}
        >
          <T size={13} weight={600} color={theme.accent}>
            {t('End the agenda here')}
          </T>
        </Pressable>
      ) : null}
    </View>
  )
}

function overText(timer: Timer) {
  const minutes = Math.floor(timer.overBy / 60000)
  return minutes >= 1
    ? t('{title}: {minutes} min over', { title: timer.item.title, minutes })
    : t('{title} is over time', { title: timer.item.title })
}

function about(ms: number) {
  return t('about {count} min', { count: Math.max(1, Math.round(ms / 60000)) })
}

function timerText({ elapsed, planned, over }: Timer, approx: boolean) {
  const say = (ms: number) => (approx ? about(ms) : clock(Math.max(0, ms)))
  if (!planned) return say(elapsed)
  return over
    ? t('+{time} over', { time: say(elapsed - planned) })
    : t('{time} left', { time: say(planned - elapsed) })
}

function paint(time: ReturnType<typeof itemTime>, item: AgendaItem, approx: boolean) {
  const plan = item.minutes ? ' / ' + t('{minutes} min', { minutes: item.minutes }) : ''
  const say = (ms: number) => (approx ? about(ms) : clock(Math.max(0, ms)))
  if (time.kind === 'left') return { text: t('{time} left', { time: say(time.ms) }), over: false }
  if (time.kind === 'over') return { text: t('+{time} over', { time: say(time.ms) }), over: true }
  if (time.kind === 'spent' || time.kind === 'over-done') {
    return { text: clock(time.ms) + plan, over: time.kind === 'over-done' }
  }
  if (time.kind === 'plan') {
    return { text: t('{minutes} min', { minutes: item.minutes }), over: false }
  }
  return { text: '', over: false }
}

function ItemRow({
  item,
  current,
  time,
  onCheck,
  onTalk
}: {
  item: AgendaItem
  current: boolean
  time: { text: string; over: boolean }
  onCheck: () => void
  onTalk: () => void
}) {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 44,
        paddingHorizontal: 6,
        borderRadius: 10,
        backgroundColor: current ? theme.accentSoft : 'transparent'
      }}
    >
      <Pressable
        accessibilityRole='checkbox'
        accessibilityState={{ checked: item.done }}
        accessibilityLabel={
          item.done
            ? t('Not done: {item}', { item: item.title })
            : t('Done: {item}', { item: item.title })
        }
        onPress={onCheck}
        hitSlop={10}
        style={{
          width: 22,
          height: 22,
          borderRadius: theme.ios ? 11 : 6,
          borderWidth: 2,
          borderColor: item.done ? theme.accent : theme.borderMuted,
          backgroundColor: item.done ? theme.accent : 'transparent',
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        {item.done ? <Icon name='check' size={14} color={theme.onAccent} /> : null}
      </Pressable>
      <Pressable
        accessibilityRole='button'
        accessibilityHint={t('Talk about this now')}
        onPress={onTalk}
        style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}
      >
        <T
          size={15}
          weight={current ? 700 : 500}
          color={item.done ? theme.text4 : theme.text}
          style={{ textDecorationLine: item.done ? 'line-through' : 'none' }}
        >
          {item.title}
        </T>
      </Pressable>
      <T size={12} mono color={time.over ? theme.warning : theme.text3}>
        {time.text}
      </T>
    </View>
  )
}

// What the agenda ended with, nobody got to: the list, and what to do with it (leftBox)
function Left({
  roomId,
  plan,
  meeting
}: {
  roomId: string
  plan: Agenda
  meeting: agenda.MeetingOfCall | null
}) {
  const theme = useTheme()
  const left = undiscussed(plan)
  const onNext = meeting ? nextToEdit(roomId, meeting.id, meeting.date) : null
  const schedule = () => {
    const wasThere = new Set(left.map((item) => item.id))
    const items = [...plan.items.filter((item) => !wasThere.has(item.id)), ...left]
      .filter((item, i, all) => all.findIndex((other) => other.title === item.title) === i)
      .slice(0, 30)
    scheduleNext(roomId, {
      title: meeting?.title || '',
      minutes: meeting?.minutes || undefined,
      template: meeting?.template || undefined,
      date: weekAfter(meeting?.date) || undefined,
      agenda: items,
      people: peopleIn(roomId).map((person) => {
        const one = who(roomId, person.key)
        return one.name || '#' + one.tag
      })
    })
  }
  return (
    <View
      style={{
        padding: 14,
        borderRadius: 18,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border,
        gap: 6
      }}
    >
      <Eyebrow>{t('NOT COVERED · {count}', { count: left.length })}</Eyebrow>
      {left.map((item) => (
        <T key={item.id} size={14}>
          {item.title}
        </T>
      ))}
      {onNext && meeting ? (
        <Button
          small
          label={t('Put on the next meeting')}
          onPress={() => putOnNext(roomId, meeting.id, meeting.date, left)}
          style={{ alignSelf: 'flex-start' }}
        />
      ) : meeting?.repeats ? (
        <T size={12} muted>
          {t('They will be offered at the next meeting, under Last time.')}
        </T>
      ) : (
        <Button
          small
          label={t('Schedule the next one')}
          onPress={schedule}
          style={{ alignSelf: 'flex-start' }}
        />
      )}
    </View>
  )
}

function Adder({ onAdd }: { onAdd: (title: string) => void }) {
  const theme = useTheme()
  const [text, setText] = useState('')
  const add = () => {
    const title = text.trim()
    if (!title) return
    onAdd(title)
    setText('')
  }
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <TextInput
        value={text}
        onChangeText={setText}
        maxLength={120}
        placeholder={t('Add an item…')}
        placeholderTextColor={theme.text4}
        accessibilityLabel={t('Add an agenda item')}
        onSubmitEditing={add}
        returnKeyType='done'
        style={{
          flex: 1,
          minHeight: 44,
          paddingHorizontal: 12,
          borderRadius: theme.android ? 8 : 12,
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: theme.borderStrong,
          color: theme.text,
          fontFamily: fonts[400],
          fontSize: 15
        }}
      />
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Add')}
        onPress={add}
        style={{
          width: 44,
          height: 44,
          borderRadius: theme.android ? 22 : 12,
          backgroundColor: theme.surface2,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name='plus' color={theme.text} />
      </Pressable>
    </View>
  )
}
