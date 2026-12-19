// C5: live insights beside the call (2.3, desktop call/insights.js): how the talking is shared and
// who cut in on whom, counted by the worker (talk.js) from when each person's own voice detector
// heard them, never from what they said; every device writes its person's times in the room, so
// everyone works the same numbers out. Then each person's connection (12.9, call/connection.js):
// this phone's own reading of its link to them, yours the worst of your links, the network's test
// while you're alone. Nothing is shown as a number that isn't measured; the links never are.
import { ScrollView, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Avatar, T } from '../../../ui'
import { t } from '../../../i18n'
import { insightsSignal, state } from '../state/session'
import { detailSignal, peopleIn, who } from '../state/calls'
import { clock } from '../lib/clock'
import { explain, fromLink, levelOf, wordOf, yourRoute, type Reading } from '../lib/connection'
import { isObject, listOf, numberOf } from '../lib/safe'
import { Signal } from '../parts/Signal'
import { SpeakingView } from './Speaking'

export function InsightsTab({ roomId }: { roomId: string }) {
  const theme = useTheme()
  // the worker's numbers come every second or two: only this tab is drawn again for them
  insightsSignal.use()
  const insights = state.insights
  const people = listOf(insights?.people).filter(isObject)
  const talked = people.filter((person) => numberOf(person.talkMs) > 0)
  const sum = talked.reduce((all, person) => all + Math.max(0, numberOf(person.share)), 0)
  const counted = people.filter(
    (person) => numberOf(person.interruptions) || numberOf(person.interrupted)
  )
  const label = (key: string) => {
    const person = who(roomId, key)
    const name = person.name || '#' + person.tag
    return person.me ? t('{name} (you)', { name }) : name
  }
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <T size={18} weight={700} accessibilityRole='header'>
          {t('Live insights')}
        </T>
        <T size={12} mono muted>
          {t('this meeting · {time}', { time: clock(insights?.ms) })}
        </T>
      </View>

      <Heading>{t('Talk share')}</Heading>
      {talked.length === 0 ? (
        <T size={14} muted>
          {t('Shares show up as people talk.')}
        </T>
      ) : (
        <>
          <View
            style={{
              flexDirection: 'row',
              height: 10,
              gap: 3,
              borderRadius: 5,
              overflow: 'hidden'
            }}
            accessibilityElementsHidden
          >
            {talked.map((person) => (
              <View
                key={person.key}
                style={{
                  flex: sum > 0 ? Math.max(0, numberOf(person.share)) : 1,
                  borderRadius: 5,
                  backgroundColor: theme.looks[((who(roomId, person.key).look % 5) + 5) % 5]
                }}
              />
            ))}
          </View>
          {people.map((person) => (
            <View
              key={person.key}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}
              accessible
              accessibilityLabel={
                label(person.key) +
                ', ' +
                Math.round(numberOf(person.share) * 100) +
                '%, ' +
                clock(person.talkMs)
              }
            >
              <Face roomId={roomId} keyOf={person.key} size={24} />
              <T size={16} style={{ flex: 1 }} numberOfLines={1}>
                {person.here === false
                  ? t('{name} · left', { name: label(person.key) })
                  : label(person.key)}
              </T>
              <T size={16} weight={700} mono style={{ minWidth: 44, textAlign: 'right' }}>
                {Math.round(numberOf(person.share) * 100) + '%'}
              </T>
              <T size={12} mono muted style={{ minWidth: 44, textAlign: 'right' }}>
                {clock(person.talkMs)}
              </T>
            </View>
          ))}
        </>
      )}

      <Heading>{t('Connection')}</Heading>
      <Connections roomId={roomId} />

      <Heading>{t('Interruptions')}</Heading>
      {counted.length === 0 ? (
        <T size={14} muted>
          {t('Nobody has cut in on anyone yet.')}
        </T>
      ) : (
        counted.map((person) => (
          <View
            key={person.key}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}
          >
            <Face roomId={roomId} keyOf={person.key} size={24} />
            <T size={15} style={{ flex: 1 }} numberOfLines={1}>
              {label(person.key)}
            </T>
            <T size={13} muted>
              <T size={13} mono weight={700}>
                {String(numberOf(person.interruptions))}
              </T>
              {' ' + t('cut in') + '   '}
              <T size={13} mono weight={700}>
                {String(numberOf(person.interrupted))}
              </T>
              {' ' + t('cut off')}
            </T>
          </View>
        ))
      )}

      {insights?.you && isObject(insights.you) ? <SpeakingView you={insights.you} /> : null}
      {talked.length > 0 ? (
        <T size={12} muted style={{ marginTop: 14 }}>
          {insights?.shared === false
            ? t('From when each voice was heard on this device, never what was said.')
            : t(
                'From when each voice was heard, never what was said. Everyone sees the same numbers.'
              )}
        </T>
      ) : null}
      <T size={12} muted style={{ marginTop: 14 }}>
        {t('Measured on each device and kept in the room: everyone in it can see these numbers.')}
      </T>
    </ScrollView>
  )
}

function Heading({ children }: { children: string }) {
  const theme = useTheme()
  return (
    <T
      size={12}
      weight={600}
      color={theme.text4}
      accessibilityRole='header'
      style={{ letterSpacing: 1.2, textTransform: 'uppercase', marginTop: 14, marginBottom: 6 }}
    >
      {children}
    </T>
  )
}

function Face({ roomId, keyOf, size }: { roomId: string; keyOf: string; size: number }) {
  const person = who(roomId, keyOf)
  return (
    <Avatar name={person.name || person.tag} look={person.look} photo={person.photo} size={size} />
  )
}

// The cards: you first, then the others, longest in first (connectionPeople)
function Connections({ roomId }: { roomId: string }) {
  // each link's figures, as every 'call' says them
  detailSignal.use()
  const list = peopleIn(roomId)
  const alone = !list.some((person) => !person.me)
  const mine = list.find((person) => person.me)
  const cards: { key: string; me: boolean; reading: Reading | null }[] = []
  if (mine) {
    cards.push({
      key: mine.key,
      me: true,
      // your card is the worst of your links, and says a relay when any of them goes through one
      // (P52), not "direct to everyone" from one link
      reading: alone
        ? state.netReading
        : yourRoute(
            fromLink(mine.quality),
            list.filter((other) => !other.me).map((other) => other.quality)
          )
    })
  }
  for (const person of list.filter((other) => !other.me).sort((a, b) => a.at - b.at)) {
    cards.push({ key: person.key, me: false, reading: fromLink(person.quality) })
  }
  return (
    <View style={{ gap: 8 }}>
      {cards.map((card) => (
        <Card
          key={card.key}
          roomId={roomId}
          keyOf={card.key}
          me={card.me}
          reading={card.reading}
          alone={alone}
        />
      ))}
      {alone ? <Slot /> : null}
    </View>
  )
}

function Card({
  roomId,
  keyOf,
  me,
  reading,
  alone
}: {
  roomId: string
  keyOf: string
  me: boolean
  reading: Reading | null
  alone: boolean
}) {
  const theme = useTheme()
  const person = who(roomId, keyOf)
  const name = me ? t('You') : person.name || '#' + person.tag
  const level = levelOf(reading?.level)
  const pill =
    level === 'good'
      ? { bg: theme.connGoodSoft, fg: theme.connGood }
      : level === 'fair'
        ? { bg: theme.connFairSoft, fg: theme.connFair }
        : level === 'poor'
          ? { bg: theme.connPoorSoft, fg: theme.connPoor }
          : { bg: theme.surface2, fg: theme.text3 }
  const line = explain(reading, { me, alone })
  return (
    <View
      accessible
      accessibilityLabel={
        t('{name}: {level}', { name, level: wordOf(level, reading) }) + '. ' + line
      }
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          padding: 12,
          borderRadius: 14,
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: theme.border
        }}
      >
        <Avatar
          name={person.name || person.tag}
          look={person.look}
          photo={person.photo}
          size={34}
        />
        <T size={16} weight={600} style={{ flex: 1 }} numberOfLines={1}>
          {name}
        </T>
        <Signal level={level} />
        <View
          style={{
            paddingVertical: 4,
            paddingHorizontal: 10,
            borderRadius: 999,
            backgroundColor: pill.bg
          }}
        >
          <T size={13} weight={600} color={pill.fg}>
            {wordOf(level, reading)}
          </T>
        </View>
      </View>
      <T size={12} muted style={{ marginTop: 4 }}>
        {line}
      </T>
    </View>
  )
}

function Slot() {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: theme.borderStrong
      }}
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.text4 }} />
      <T size={13} muted>
        {t('Others show up here when they join.')}
      </T>
    </View>
  )
}
