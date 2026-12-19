import { ScrollView, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Avatar, T } from '../../../ui'
import { t } from '../../../i18n'
import { who } from '../state/calls'
import { clock } from '../lib/clock'
import { isObject, listOf, numberOf } from '../lib/safe'
import { SpeakingView } from '../panel/Speaking'

export function InsightsView({ roomId, notes }: { roomId: string; notes: any }) {
  const theme = useTheme()
  const insights = isObject(notes.insights) ? notes.insights : null
  if (!insights) return null
  const people = listOf(insights.people).filter(isObject)
  const silences = isObject(insights.silences) ? insights.silences : { count: 0, longestMs: 0 }
  const known = (value: unknown) => (value === null || value === undefined ? '—' : String(value))
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <View style={{ width: '31%' }}>
          <Stat label={t('Length')} value={clock(insights.durationMs)} mono />
        </View>
        <View style={{ width: '31%' }}>
          <Stat label={t('People')} value={String(people.length)} />
        </View>
        <View style={{ width: '31%' }}>
          <Stat
            label={t('Balance')}
            value={balanceLabel(numberOf(insights.balance), people.length)}
          />
        </View>
        <View style={{ width: '48%' }}>
          <Stat
            label={t('Silences')}
            value={
              numberOf(silences.count) === 0
                ? t('None|silences')
                : t('{count} · longest {time}', {
                    count: numberOf(silences.count),
                    time: clock(silences.longestMs)
                  })
            }
          />
        </View>
        <View style={{ width: '48%' }}>
          <Stat label={t('Turns')} value={String(numberOf(insights.turns))} />
        </View>
      </View>
      <View
        style={{ flexDirection: 'row', height: 10, gap: 3, borderRadius: 5, overflow: 'hidden' }}
        accessibilityElementsHidden
      >
        {people
          .filter((person) => numberOf(person.talkMs) > 0)
          .map((person) => (
            <View
              key={person.key}
              style={{
                flex: Math.max(0.0001, numberOf(person.share)),
                borderRadius: 5,
                backgroundColor: theme.looks[((who(roomId, person.key).look % 5) + 5) % 5]
              }}
            />
          ))}
      </View>
      {people.map((person) => {
        const profile = who(roomId, person.key)
        const name = profile.name || '#' + profile.tag
        const facts: [string, string][] = [
          [t('Talked'), clock(person.talkMs)],
          [t('Words'), known(person.words)],
          ...(profile.me
            ? ([
                [t('Pace'), person.wpm ? t('{count} words a minute', { count: person.wpm }) : '—']
              ] as [string, string][])
            : []),
          [t('Turns'), String(numberOf(person.turns))],
          [t('Longest turn'), clock(person.longestTurnMs)],
          [t('Questions'), known(person.questions)],
          [t('Started over someone'), String(numberOf(person.interruptions))],
          [t('Talked over'), String(numberOf(person.interrupted))],
          [
            t('Starts after the last speaker'),
            person.avgResponseMs ? (numberOf(person.avgResponseMs) / 1000).toFixed(1) + ' s' : '—'
          ]
        ]
        return (
          <View
            key={person.key}
            style={{
              padding: 12,
              borderRadius: 14,
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: theme.border,
              gap: 8
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar
                name={profile.name || profile.tag}
                look={profile.look}
                photo={profile.photo}
                size={34}
              />
              <T size={15} weight={700} style={{ flex: 1 }} numberOfLines={1}>
                {profile.me ? t('{name} (you)', { name }) : name}
              </T>
              <T size={15} mono weight={700}>
                {Math.round(numberOf(person.share) * 100) + '%'}
              </T>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 }}>
              {facts.map(([label, value]) => (
                <View
                  key={label}
                  style={{ width: '50%', flexDirection: 'row', gap: 6, paddingEnd: 8 }}
                >
                  <T size={12.5} muted style={{ flex: 1 }} numberOfLines={2}>
                    {label}
                  </T>
                  <T size={12.5} mono>
                    {value}
                  </T>
                </View>
              ))}
            </View>
          </View>
        )
      })}
      {notes.you && numberOf(notes.you.words) > 0 ? <SpeakingView you={notes.you} /> : null}
      <T size={12} muted>
        {t(
          'Talk and turns come from when each mic picked up sound over its room’s noise; words and pace from the transcript.'
        )}
      </T>
    </ScrollView>
  )
}

export function Stat({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  const theme = useTheme()
  return (
    <View
      style={{
        flex: 1,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 12,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border
      }}
      accessible
      accessibilityLabel={label + ': ' + value}
    >
      <T
        size={10.5}
        weight={600}
        color={theme.text4}
        style={{ letterSpacing: 1.05, textTransform: 'uppercase' }}
      >
        {label}
      </T>
      <T size={20} weight={700} mono={mono} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </T>
    </View>
  )
}

export function balanceLabel(balance: number, people: number) {
  if (people < 2) return '—'
  if (balance >= 0.75) return t('Even')
  if (balance >= 0.45) return t('Uneven')
  return t('One voice mostly')
}
