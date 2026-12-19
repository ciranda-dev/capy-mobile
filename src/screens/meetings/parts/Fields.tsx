import { Pressable, TextInput, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { T } from '../../../ui'
import { t } from '../../../i18n'
import { WEEKDAY_LETTERS, WEEKDAY_NAMES, cityOf, lengthName, myZone, shortDate } from '../time'
import { MAX_TITLE, TEMPLATES, templateOf, type FormState } from '../editor-state'
import type { WhenMode } from './WhenPicker'
import { FormGroup, Row, rowStyle, timeText } from './Form'

export function Fields({
  state,
  single,
  proposing,
  repeatShort,
  set,
  openWhen,
  setPicking
}: {
  state: FormState
  single: boolean
  proposing: boolean
  repeatShort: string
  set: (change: Partial<FormState>) => void
  openWhen: (mode: WhenMode | 'until') => void
  setPicking: (picking: 'length' | 'zone' | 'repeat' | 'ends') => void
}) {
  const theme = useTheme()
  return (
    <FormGroup>
      <View style={rowStyle(theme)}>
        <T weight={600}>{t('Title')}</T>
        <TextInput
          value={state.title}
          onChangeText={(title) => set({ title, titleTouched: true })}
          maxLength={MAX_TITLE}
          placeholder={t('{template} title', {
            template: TEMPLATES[templateOf(state.template)].label()
          })}
          placeholderTextColor={theme.text4}
          selectionColor={theme.accent}
          accessibilityLabel={t('Title')}
          autoCorrect
          returnKeyType='done'
          style={{
            flex: 1,
            textAlign: 'right',
            fontFamily: fonts[400],
            fontSize: 15,
            color: theme.text,
            paddingVertical: 8
          }}
        />
      </View>
      {proposing ? null : (
        <Row
          label={t('Date')}
          value={shortDate(state.date)}
          mono
          onPress={() => openWhen('date')}
        />
      )}
      {proposing ? null : (
        <Row
          label={t('Start|time')}
          value={timeText(state.time)}
          mono
          onPress={() => openWhen('time')}
        />
      )}
      <Row
        label={t('Length')}
        value={lengthName(state.minutes)}
        chevron
        onPress={() => setPicking('length')}
      />
      <Row
        label={t('Time zone')}
        value={
          state.tz === myZone() ? t('{city} (yours)', { city: cityOf(state.tz) }) : cityOf(state.tz)
        }
        chevron
        disabled={single}
        onPress={() => setPicking('zone')}
      />
      {single || proposing ? null : (
        <Row
          label={t('Repeats')}
          value={repeatShort || ''}
          chevron
          onPress={() => setPicking('repeat')}
        />
      )}
      {!single && !proposing && (state.freq === 'weekly' || state.freq === 'biweekly') ? (
        <Days days={state.days} onChange={(days) => set({ days })} />
      ) : null}
      {!single && !proposing && state.freq !== 'none' ? (
        <Row
          label={t('Ends')}
          value={state.until ? t('Ends on a date') : t('Never ends')}
          chevron
          onPress={() => setPicking('ends')}
        />
      ) : null}
      {!single && !proposing && state.freq !== 'none' && state.until ? (
        <Row
          label={t('Last date')}
          value={shortDate(state.until)}
          mono
          onPress={() => openWhen('until')}
        />
      ) : null}
    </FormGroup>
  )
}

function Days({ days, onChange }: { days: number[]; onChange: (days: number[]) => void }) {
  const theme = useTheme()
  const letters = WEEKDAY_LETTERS()
  const names = WEEKDAY_NAMES()
  return (
    <View
      accessibilityRole='none'
      accessibilityLabel={t('On these days')}
      style={[rowStyle(theme), { justifyContent: 'space-between', gap: 4 }]}
    >
      {[1, 2, 3, 4, 5, 6, 0].map((day) => {
        const on = days.includes(day)
        return (
          <Pressable
            key={day}
            accessibilityRole='checkbox'
            accessibilityState={{ checked: on }}
            accessibilityLabel={names[day]}
            onPress={() => {
              const next = on ? days.filter((d) => d !== day) : [...days, day]
              onChange(next.length ? next.sort((a, b) => a - b) : [day])
            }}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? theme.accent : theme.surface2,
              borderWidth: 1,
              borderColor: on ? theme.accent : theme.border
            }}
          >
            <T size={14} weight={700} color={on ? theme.onAccent : theme.text2}>
              {letters[day]}
            </T>
          </Pressable>
        )
      })}
    </View>
  )
}
