// Going / Maybe / Can't, yours, on one occurrence (the desktop's schedule/detail.js rsvp()). On a
// row of Upcoming (mobile.css .rsvp): the answer you gave as one green pill that opens the three,
// or Going and Maybe while you haven't answered; in a meeting's details, the three side by side.
// In a room this phone can't write in yet they're off and say why, instead of failing on a tap.
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Icon, T } from '../../../ui'
import { LANGUAGES, t, tIn } from '../../../i18n'
import { answer, lockedOut } from '../state'
import type { Answer, Item } from '../sane'
import { ChoiceSheet } from './Choices'
import { Reserve } from './Reserve'

export const ANSWERS: [Answer, () => string][] = [
  ['yes', () => t('Going')],
  ['maybe', () => t('Maybe')],
  ['no', () => t("Can't")]
]

export function labelOf(value: Answer) {
  return ANSWERS.find(([one]) => one === value)?.[1]() ?? ''
}

function Pill({
  label,
  on,
  kind,
  onPress,
  disabled,
  big
}: {
  label: string
  on: boolean
  kind: Answer
  onPress: () => void
  disabled?: boolean
  big?: boolean
}) {
  const theme = useTheme()
  // .rsvp span.on: green for Going; the desktop's amber Maybe and red Can't
  const look = disabled
    ? { bg: theme.btn2BgOff, fg: theme.btn2InkOff, border: theme.btn2LineOff }
    : !on
      ? { bg: 'transparent', fg: theme.text2, border: theme.borderStrong }
      : kind === 'yes'
        ? { bg: theme.successSoft, fg: theme.success, border: theme.successBorder }
        : kind === 'maybe'
          ? { bg: theme.warningSoft, fg: theme.warning, border: theme.warningSoft }
          : { bg: theme.dangerSoft, fg: theme.danger, border: theme.dangerBorder }
  return (
    <Pressable
      accessibilityRole='radio'
      accessibilityState={{ checked: on, disabled: !!disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={big ? 0 : 6}
      style={({ pressed }) => ({
        flex: big ? 1 : undefined,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        minHeight: big ? 44 : 30,
        paddingHorizontal: big ? 12 : 10,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: look.border,
        backgroundColor: pressed && !on ? theme.rowPressed : look.bg
      })}
    >
      {big ? (
        // the check keeps its place when off, so the label never moves (10.8)
        <View style={{ opacity: on ? 1 : 0 }}>
          <Icon name='check' size={16} color={look.fg} />
        </View>
      ) : null}
      <T size={big ? 15 : 13} weight={600} color={look.fg} numberOfLines={1}>
        {label}
      </T>
    </Pressable>
  )
}

// Every way the row's answer can look, in every language, so answering (or switching the
// language) never moves the row (10.8)
const KEYS: Record<Answer, string> = { yes: 'Going', maybe: 'Maybe', no: "Can't" }
export function rsvpGhosts() {
  const out = []
  for (const { code } of LANGUAGES) {
    for (const values of [['yes', 'maybe'], ['yes'], ['maybe'], ['no']] as Answer[][]) {
      out.push(
        <View key={code + values.join()} style={{ flexDirection: 'row', gap: 6 }}>
          {values.map((value) => (
            <Pill
              key={value}
              kind={value}
              label={tIn(code, KEYS[value])}
              on={false}
              onPress={() => {}}
            />
          ))}
        </View>
      )
    }
  }
  return out
}

export function Rsvp({ item, full }: { item: Item; full?: boolean }) {
  const [choosing, setChoosing] = useState(false)
  const locked = lockedOut(item.roomId)
  const pick = (value: Answer) => {
    if (item.answer !== value) answer(item, value)
  }
  if (full) {
    return (
      <View
        accessibilityRole='radiogroup'
        accessibilityLabel={locked || t('Are you going?')}
        style={{ flexDirection: 'row', gap: 8 }}
      >
        {ANSWERS.map(([value, label]) => (
          <Pill
            key={value}
            big
            kind={value}
            label={label()}
            on={item.answer === value}
            disabled={!!locked}
            onPress={() => pick(value)}
          />
        ))}
      </View>
    )
  }
  const shown: Answer[] = item.answer ? [item.answer] : ['yes', 'maybe']
  return (
    <Reserve variants={rsvpGhosts()}>
      <View
        accessibilityRole='radiogroup'
        accessibilityLabel={locked || t('Are you going?')}
        style={{ flexDirection: 'row', gap: 6 }}
      >
        {shown.map((value) => (
          <Pill
            key={value}
            kind={value}
            label={labelOf(value)}
            on={item.answer === value}
            disabled={!!locked}
            onPress={() => (item.answer ? setChoosing(true) : pick(value))}
          />
        ))}
        <ChoiceSheet
          visible={choosing}
          title={t('Are you going?')}
          value={item.answer}
          choices={ANSWERS.map(([value, label]) => ({ value, label: label() }))}
          onPick={(value) => {
            setChoosing(false)
            pick(value as Answer)
          }}
          onClose={() => setChoosing(false)}
        />
      </View>
    </Reserve>
  )
}
