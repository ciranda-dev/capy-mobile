// The call's round (11.6, desktop call/round.js): everyone in the call speaks in turn for 1 to 2
// minutes each, in an order drawn at random that is the same on every device; anyone presses Next,
// Skip, pause or End. The timer goes green, amber with 20 s left (and says "20 s left": colour is
// never alone, spec §8) and red once the time is up. The card keeps its boxes whatever it says.
import { Pressable, View } from 'react-native'
import { useSyncExternalStore } from 'react'
import { useTheme } from '../../../theme/theme'
import { Avatar, Button, Eyebrow, T } from '../../../ui'
import { t } from '../../../i18n'
import * as round from '../state/round'
import { tickSignal } from '../state/session'
import { who } from '../state/calls'
import { entriesOf } from '../../meetings/state'
import { clock } from '../lib/clock'
import { textOf } from '../lib/safe'
import type { MeetingOfCall } from '../state/agenda'

function timeLabel(secs: number) {
  return secs === 90 ? '1:30' : t('{minutes} min', { minutes: secs / 60 })
}

// The blockers this person wrote in the daily check-in (11.5) for the call's meeting
function blockerOf(roomId: string, meeting: MeetingOfCall | null, key: string) {
  if (!meeting || !key) return null
  try {
    const entry: any = (entriesOf(roomId, meeting.id, meeting.date) as any[]).find(
      (e) => e?.key === key
    )
    const lines = textOf(entry?.blockers, 5000).split('\n').filter(Boolean)
    return lines.length ? lines.join(' · ') : null
  } catch {
    return null
  }
}

export function RoundCard({ roomId, meeting }: { roomId: string; meeting: MeetingOfCall | null }) {
  const theme = useTheme()
  round.signal.use()
  useSyncExternalStore(tickSignal.subscribe, tickSignal.revision)
  const now = round.roundOf(roomId)
  const going = !!now && !now.finished
  if (!going) {
    const choice = round.choiceNow()
    return (
      <View style={{ gap: 10 }}>
        <Eyebrow>{now ? t('ROUND · DONE') : t('ROUND')}</Eyebrow>
        <T size={14} color={theme.text2}>
          {now
            ? t('Everyone had their turn. Start another round?')
            : t('Everyone speaks in turn, in a random order, and anyone can move it along.')}
        </T>
        <View
          style={{ flexDirection: 'row', gap: 8 }}
          accessibilityRole='radiogroup'
          accessibilityLabel={t('Time for each person')}
        >
          {round.CHOICES.map((secs) => {
            const on = secs === choice
            return (
              <Pressable
                key={secs}
                accessibilityRole='radio'
                accessibilityState={{ checked: on }}
                onPress={() => round.pick(secs)}
                style={{
                  flex: 1,
                  minHeight: 40,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: on ? theme.accent : theme.borderStrong,
                  backgroundColor: on ? theme.accentSoft : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <T size={14} weight={600} color={on ? theme.accent : theme.text2}>
                  {timeLabel(secs)}
                </T>
              </Pressable>
            )
          })}
        </View>
        <Button
          kind='primary'
          icon='play'
          label={now ? t('Start another round') : t('Start a round')}
          onPress={() => round.start(roomId)}
        />
      </View>
    )
  }
  const total = now.order.length
  const person = who(roomId, now.current)
  const name = person.name || '#' + person.tag
  const timer = round.timerOf(now)
  const last = now.turn === total - 1
  const blocker = blockerOf(roomId, meeting, now.current)
  const color = !timer
    ? theme.success
    : timer.phase === 'over'
      ? theme.danger
      : timer.phase === 'warn'
        ? theme.warning
        : theme.success
  const width = timer ? Math.min(100, (timer.elapsed / timer.total) * 100) : 0
  const status = !timer
    ? ''
    : now.paused
      ? t('Paused')
      : timer.phase === 'over'
        ? t("Time's up")
        : timer.phase === 'warn'
          ? t('{seconds} s left', { seconds: Math.ceil(timer.left / 1000) })
          : t('{time} each', { time: timeLabel(now.secs) })
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Eyebrow>
            {t('ROUND · {current} OF {total}', { current: Math.min(now.turn + 1, total), total })}
          </Eyebrow>
        </View>
        <Button
          small
          kind='ghost'
          label={t('End round')}
          onPress={() => round.act(roomId, 'stop')}
        />
      </View>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
        accessibilityLiveRegion='polite'
      >
        <Avatar
          name={person.name || person.tag}
          look={person.look}
          photo={person.photo}
          size={40}
        />
        <T size={16} weight={700} style={{ flex: 1 }}>
          {person.me ? t('{name} (you)', { name }) : name}
        </T>
      </View>
      {blocker ? (
        <T size={13} color={theme.text2}>
          <T size={11} mono color={theme.warning}>
            {t('BLOCKER') + '  '}
          </T>
          {blocker}
        </T>
      ) : null}
      <View
        style={{ height: 6, borderRadius: 3, backgroundColor: theme.surface2, overflow: 'hidden' }}
      >
        <View style={{ width: `${width}%`, height: 6, backgroundColor: color }} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <T size={18} mono weight={600} color={color} accessibilityRole='timer'>
          {!timer
            ? ''
            : timer.phase === 'over'
              ? '+' + clock(timer.elapsed - timer.total)
              : clock(Math.max(0, timer.left))}
        </T>
        <T size={13} muted style={{ flex: 1 }}>
          {status}
        </T>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          small
          icon={now.paused ? 'play' : 'pause'}
          label=''
          accessibilityLabel={now.paused ? t('Resume the timer') : t('Pause the timer')}
          onPress={() => round.act(roomId, now.paused ? 'resume' : 'pause')}
        />
        <Button
          small
          label={t('Skip')}
          disabled={last}
          onPress={() => round.act(roomId, 'skip')}
          style={{ flex: 1 }}
        />
        <Button
          small
          kind='primary'
          icon={last ? 'check' : 'chev-r'}
          label={last ? t('Finish') : t('Next')}
          onPress={() => round.act(roomId, 'next')}
          style={{ flex: 1 }}
        />
      </View>
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
        accessibilityLabel={t('Order')}
      >
        {now.order.map((key, i) => {
          const one = who(roomId, key)
          return (
            <View
              key={key + i}
              style={{
                padding: 2,
                borderRadius: 999,
                borderWidth: 2,
                borderColor: i === now.turn ? theme.accent : 'transparent',
                opacity: i < now.turn ? 0.4 : 1
              }}
              accessible
              accessibilityLabel={
                (one.name || '#' + one.tag) + (i < now.turn ? ' · ' + t('spoke') : '')
              }
            >
              <Avatar name={one.name || one.tag} look={one.look} photo={one.photo} size={24} />
            </View>
          )
        })}
      </View>
    </View>
  )
}
