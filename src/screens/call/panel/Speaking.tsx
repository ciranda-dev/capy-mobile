// "Your speaking" (desktop call/insights.js speakingView): how you spoke, from your own transcript
// only, worded as what it may be, never a verdict; nobody else's is ever read this way. Shown in
// the call's Insights and in its notes, and only when this phone transcribed your voice
import { View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { T } from '../../../ui'
import { lang, t } from '../../../i18n'
import { clock } from '../lib/clock'
import { isObject, listOf, numberOf, textOf } from '../lib/safe'

// The words come lower case: English's "I" stands up again, in English only (a Catalan or
// Portuguese "i" is another word: P4)
function shown(text: unknown) {
  const words = textOf(text, 80)
  return lang === 'en' ? words.replace(/(^|[\s-])i(?=$|[\s-])/g, '$1I') : words
}

export function SpeakingView({ you }: { you: any }) {
  const theme = useTheme()
  const counts = isObject(you.counts) ? you.counts : {}
  const entries = (value: unknown) => listOf(value).filter(isObject)
  const said = [...entries(you.repetitions), ...entries(you.phrases)].sort(
    (a, b) => numberOf(b.count) - numberOf(a.count)
  )
  const fillers = Object.entries(isObject(you.fillers) ? you.fillers : {})
    .map(([text, count]) => ({ text, count: numberOf(count) }))
    .sort((a, b) => b.count - a.count || (a.text < b.text ? -1 : 1))
  const restarts = [...new Set(entries(you.partWords).map((part) => textOf(part.text, 80)))]
  const longest = Math.max(0, ...entries(you.pauses).map((pause) => numberOf(pause.ms)))
  const pace = isObject(you.pace) ? you.pace : { wpm: 0, level: null }
  const hits = listOf(you.fillerHits)
  const marks = hits.slice(0, 5).map((hit: any) => clock(hit?.at))
  if (hits.length > 5) marks.push('+' + (hits.length - 5))
  // The words said twice, the fillers and the restarts are counted only in the languages the worker
  // has lists for (en, pt, es); spoken only in another, they say so instead of a 0 nobody counted
  // (P1). Long pauses end at any script's sentence end, so they always count
  const uncounted = you.counted === 0 && numberOf(you.words) > 0
  const items: {
    name: string
    line: string
    count: number | null
    chips: string[]
    marks?: string
  }[] = []
  if (typeof pace.level === 'string' && pace.level) {
    items.push({
      name: t('Pace'),
      line: t('Words a minute across the parts you spoke'),
      count: numberOf(pace.wpm),
      chips: [t(pace.level)]
    })
  }
  items.push({
    name: t('Repeated words'),
    line: t('Words or phrases you may have said twice in a row'),
    count: uncounted ? null : numberOf(counts.repetitions) + numberOf(counts.phrases),
    chips: said.slice(0, 3).map(({ text, count }) => shown(text) + ' ×' + (numberOf(count) + 1))
  })
  items.push({
    name: t('Filler words'),
    line: t('Sounds like “um” and words like “like” that may be fillers'),
    count: uncounted ? null : numberOf(counts.fillers),
    chips: [
      ...(numberOf(counts.fillers) > 0 && typeof you.fillersPerMinute === 'number'
        ? [t('{count} a minute', { count: numberOf(you.fillersPerMinute).toFixed(1) })]
        : []),
      ...fillers.slice(0, 3).map(({ text, count }) => shown(text) + ' ×' + count)
    ],
    marks: marks.join(' · ')
  })
  items.push({
    name: t('Restarted words'),
    line: t('Words that may have started over, like “b-but”'),
    count: uncounted ? null : numberOf(counts.partWords),
    chips: restarts.slice(0, 3).map(shown)
  })
  items.push({
    name: t('Long pauses'),
    line: t('Pauses of a second or more that may be mid-sentence'),
    count: numberOf(counts.pauses),
    chips: longest ? [t('longest {time}', { time: (longest / 1000).toFixed(1) + ' s' })] : []
  })
  return (
    <View style={{ marginTop: 14 }}>
      <T
        size={12}
        weight={600}
        color={theme.text4}
        accessibilityRole='header'
        style={{ letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 4 }}
      >
        {t('Your speaking')}
      </T>
      <T size={13} muted style={{ marginBottom: 8 }}>
        {t('From {count} of your words, as your own device transcribed them.', {
          count: numberOf(you.words)
        })}
      </T>
      {items.map((item) => (
        <View
          key={item.name}
          style={{ paddingVertical: 8, borderBottomWidth: 1, borderColor: theme.border, gap: 4 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T size={15} weight={600}>
                {item.name}
              </T>
              <T size={12.5} muted>
                {item.count === null ? t('Not available in this language') : item.line}
              </T>
            </View>
            <T size={18} mono weight={700} color={item.count ? theme.text : theme.text4}>
              {item.count === null ? '—' : String(item.count)}
            </T>
          </View>
          {item.chips.length || item.marks ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {item.chips.map((chip, i) => (
                <View
                  key={i}
                  style={{
                    paddingVertical: 2,
                    paddingHorizontal: 8,
                    borderRadius: 999,
                    backgroundColor: theme.surface2
                  }}
                >
                  <T size={12} color={theme.text2}>
                    {textOf(chip, 120)}
                  </T>
                </View>
              ))}
              {item.marks ? (
                <T size={12} mono muted>
                  {item.marks}
                </T>
              ) : null}
            </View>
          ) : null}
        </View>
      ))}
      <T size={12} muted style={{ marginTop: 8 }}>
        {t(
          'Signals, not a diagnosis: the transcript leaves out many “um”s and may miss or add a word. Capy shows them only to you.'
        )}
      </T>
    </View>
  )
}
