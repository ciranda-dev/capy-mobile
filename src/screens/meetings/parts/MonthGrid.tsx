// The month to look around in (mobile.css .cal, the desktop's mini-cal in schedule/upcoming.js):
// weeks from Monday, each day marked with a dot where something is, today in the accent, a day to
// pick. On Upcoming it starts as a strip of this week and the next; opened, it is the whole month
// with its name and arrows. The editor's date sheet uses the month alone.
import { I18nManager, Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { DAY, dayName, firstOfMonth, monthTitle, startOfDay } from '../time'

const LETTERS = () => [
  t('M|Monday'),
  t('T|Tuesday'),
  t('W|Wednesday'),
  t('T|Thursday'),
  t('F|Friday'),
  t('S|Saturday'),
  t('S|Sunday')
]

// The Monday of the week a day is in (local midnight)
export function mondayOf(at: number) {
  const day = startOfDay(at)
  return startOfDay(day - ((new Date(day).getDay() + 6) % 7) * DAY + DAY / 2)
}

function addDays(at: number, days: number) {
  const date = new Date(at)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime()
}

type Props = {
  // 'strip': the two weeks from this one's Monday; 'month': the month of `month`
  mode: 'strip' | 'month'
  month: number // the first of the month shown (local midnight)
  picked: number | null
  busy: Map<number, number> // local midnight -> how many meetings
  onPick: (day: number) => void
  onShift?: (step: number) => void // the month's arrows
  onToday?: () => void
  pastOff?: boolean // the editor's date sheet: days before today can't be picked
  now?: number
}

export function MonthGrid({
  mode,
  month,
  picked,
  busy,
  onPick,
  onShift,
  onToday,
  pastOff,
  now = Date.now()
}: Props) {
  const theme = useTheme()
  const today = startOfDay(now)
  let days: (number | null)[]
  if (mode === 'strip') {
    const monday = mondayOf(now)
    days = Array.from({ length: 14 }, (_, i) => addDays(monday, i))
  } else {
    const first = new Date(month)
    const lead = (first.getDay() + 6) % 7 // weeks start on Monday
    const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
    days = [
      ...Array.from({ length: lead }, () => null),
      ...Array.from({ length: count }, (_, i) =>
        new Date(first.getFullYear(), first.getMonth(), i + 1).getTime()
      )
    ]
    while (days.length % 7) days.push(null)
  }
  const weeks: (number | null)[][] = []
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7))
  const shownMonth = mode === 'strip' ? firstOfMonth(now) : month

  return (
    <View>
      {mode === 'month' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 6 }}>
          <T size={17} weight={700} style={{ flex: 1 }} accessibilityRole='header'>
            {monthTitle(month)}
          </T>
          {onToday ? (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={t('Today')}
              onPress={onToday}
              hitSlop={6}
              style={{ paddingHorizontal: 10, minHeight: 40, justifyContent: 'center' }}
            >
              <T size={15} weight={600} color={theme.accent}>
                {t('Today')}
              </T>
            </Pressable>
          ) : null}
          {onShift ? (
            <>
              <Arrow name='chev-l' label={t('Previous month')} onPress={() => onShift(-1)} />
              <Arrow name='chev-r' label={t('Next month')} onPress={() => onShift(1)} />
            </>
          ) : null}
        </View>
      ) : null}
      <View accessibilityRole='none' accessibilityLabel={monthTitle(shownMonth)} style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', gap: 2 }}>
          {LETTERS().map((letter, i) => (
            <View key={i} style={{ flex: 1, alignItems: 'center', paddingVertical: 7 }}>
              <T
                size={11}
                weight={600}
                color={theme.text4}
                lineHeight={14}
                importantForAccessibility='no'
              >
                {letter}
              </T>
            </View>
          ))}
        </View>
        {weeks.map((week, w) => (
          <View key={w} style={{ flexDirection: 'row', gap: 2 }}>
            {week.map((day, i) => {
              if (day === null) return <View key={i} style={{ flex: 1 }} />
              const count = busy.get(day) || 0
              const isToday = day === today
              const isPicked = day === picked
              const outside = new Date(day).getMonth() !== new Date(shownMonth).getMonth()
              const off = !!pastOff && day < today
              // .cal span (--text-2), .muted (--text-3) for a day of another month
              const fg = isToday
                ? theme.onAccent
                : isPicked
                  ? theme.accent
                  : off
                    ? theme.text4
                    : outside
                      ? theme.text3
                      : theme.text2
              return (
                <Pressable
                  key={i}
                  accessibilityRole='button'
                  accessibilityState={{ selected: isPicked, disabled: off }}
                  accessibilityLabel={
                    dayName(day, { long: true }) +
                    (count
                      ? ', ' + (count === 1 ? t('1 meeting') : t('{count} meetings', { count }))
                      : '')
                  }
                  disabled={off}
                  onPress={() => onPick(day)}
                  style={({ pressed }) => ({
                    flex: 1,
                    minHeight: 34,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 9,
                    backgroundColor: isToday
                      ? theme.accent
                      : pressed
                        ? theme.rowPressed
                        : isPicked
                          ? theme.surfaceSelected
                          : 'transparent',
                    borderWidth: isPicked && !isToday ? 1 : 0,
                    borderColor: theme.accentBorder
                  })}
                >
                  <T size={13} weight={isToday || isPicked ? 700 : 400} color={fg} lineHeight={17}>
                    {String(new Date(day).getDate())}
                  </T>
                  {count ? (
                    <View
                      style={{
                        position: 'absolute',
                        bottom: 3,
                        width: 4,
                        height: 4,
                        borderRadius: 2,
                        backgroundColor: isToday ? theme.onAccent : theme.accent
                      }}
                    />
                  ) : null}
                </Pressable>
              )
            })}
          </View>
        ))}
      </View>
    </View>
  )
}

function Arrow({ name, label, onPress }: { name: string; label: string; onPress: () => void }) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: theme.android ? 20 : 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? theme.rowPressed : 'transparent',
        transform: I18nManager.isRTL ? [{ scaleX: -1 }] : undefined
      })}
    >
      <Icon name={name} size={20} color={theme.text2} />
    </Pressable>
  )
}
