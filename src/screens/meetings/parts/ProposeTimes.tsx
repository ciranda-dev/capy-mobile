import { Platform, Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { COUNT } from '../../../lib/limits'
import { mayAddSlot, mayRemoveSlot, nextSlot, type Slot } from '../../../lib/proposals'
import { shortDate } from '../time'
import { pickAndroid, type WhenMode } from './WhenPicker'
import { FormGroup, rowStyle, timeText } from './Form'

export function ProposeTimes({
  slots,
  setSlots,
  same,
  past,
  setPicking
}: {
  slots: Slot[]
  setSlots: React.Dispatch<React.SetStateAction<Slot[]>>
  same: number[]
  past: number[]
  setPicking: (picking: { slot: number; mode: WhenMode }) => void
}) {
  const theme = useTheme()
  const more = mayAddSlot(slots)
  const onPick = (slot: number, which: WhenMode) => {
    const value = which === 'date' ? slots[slot].date : slots[slot].time
    const put = (picked: string) =>
      setSlots((now) => now.map((one, i) => (i === slot ? { ...one, [which]: picked } : one)))
    if (Platform.OS === 'android') pickAndroid(which, value, put)
    else setPicking({ slot, mode: which })
  }
  const onAdd = () =>
    setSlots((now) => (mayAddSlot(now) ? [...now, nextSlot(now[now.length - 1])] : now))
  const onRemove = (slot: number) => setSlots((now) => now.filter((_, i) => i !== slot))
  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'baseline',
          marginTop: 20,
          marginHorizontal: 20,
          marginBottom: 2
        }}
      >
        <T
          size={12}
          weight={600}
          color={theme.text4}
          accessibilityRole='header'
          style={{ flex: 1, letterSpacing: 1.2, textTransform: 'uppercase' }}
        >
          {t('Times to propose')}
        </T>
        <T size={12} mono color={theme.text4}>
          {t('{count} of {total}', { count: slots.length, total: COUNT.proposalSlotsMax })}
        </T>
      </View>
      <FormGroup>
        {slots.map((slot, i) => {
          const problem = same.includes(i)
            ? t('Two times are the same')
            : past.includes(i)
              ? t('This time has passed')
              : ''
          return (
            <View key={i} style={[rowStyle(theme), { flexWrap: 'wrap', rowGap: 4 }]}>
              <T size={12} mono muted style={{ width: 16 }}>
                {String(i + 1)}
              </T>
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={
                  t('Time {number}', { number: i + 1 }) +
                  ', ' +
                  t('Date') +
                  ', ' +
                  shortDate(slot.date)
                }
                onPress={() => onPick(i, 'date')}
                hitSlop={6}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: 40,
                  justifyContent: 'center',
                  paddingHorizontal: 10,
                  borderRadius: 10,
                  backgroundColor: pressed ? theme.rowPressed : theme.surface2
                })}
              >
                <T size={15} mono color={problem ? theme.danger : theme.text}>
                  {shortDate(slot.date)}
                </T>
              </Pressable>
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={
                  t('Time {number}', { number: i + 1 }) +
                  ', ' +
                  t('Start|time') +
                  ', ' +
                  timeText(slot.time)
                }
                onPress={() => onPick(i, 'time')}
                hitSlop={6}
                style={({ pressed }) => ({
                  minHeight: 40,
                  minWidth: 76,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 10,
                  borderRadius: 10,
                  backgroundColor: pressed ? theme.rowPressed : theme.surface2
                })}
              >
                <T size={15} mono color={problem ? theme.danger : theme.text}>
                  {timeText(slot.time)}
                </T>
              </Pressable>
              {mayRemoveSlot(i) ? (
                <Pressable
                  accessibilityRole='button'
                  accessibilityLabel={t('Remove time {number}', { number: i + 1 })}
                  onPress={() => onRemove(i)}
                  hitSlop={8}
                  style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon name='x' size={18} color={theme.text3} />
                </Pressable>
              ) : (
                <View style={{ width: 32 }} />
              )}
              {problem ? (
                <T
                  size={13}
                  color={theme.danger}
                  accessibilityLiveRegion='polite'
                  style={{ width: '100%', paddingStart: 28 }}
                >
                  {problem}
                </T>
              ) : null}
            </View>
          )
        })}
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={
            more ? t('Add a time') : t('Up to {count} times', { count: COUNT.proposalSlotsMax })
          }
          accessibilityState={{ disabled: !more }}
          disabled={!more}
          onPress={onAdd}
          style={({ pressed }) => [
            rowStyle(theme),
            pressed ? { backgroundColor: theme.rowPressed } : null
          ]}
        >
          <View style={{ width: 24, alignItems: 'center' }}>
            <Icon name='plus' size={18} color={more ? theme.accent : theme.btn2InkOff} />
          </View>
          <T weight={600} color={more ? theme.accent : theme.btn2InkOff}>
            {more ? t('Add a time') : t('Up to {count} times', { count: COUNT.proposalSlotsMax })}
          </T>
        </Pressable>
      </FormGroup>
    </>
  )
}

export function ProposeNote() {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 8,
        marginHorizontal: 20,
        marginTop: 12,
        padding: 12,
        borderRadius: 12,
        backgroundColor: theme.surface2
      }}
    >
      <Icon name='info' size={18} color={theme.text3} />
      <View style={{ flex: 1, gap: 6 }}>
        <T size={13} color={theme.text2}>
          {t(
            'Everyone in the room marks each time Yes, If needed or No, and you pick one. Their answers are seen by the room.'
          )}
        </T>
        <T size={13} color={theme.text2}>
          {t(
            'People on a Capy before 1.0.21 or a phone before 0.0.11 see a line saying you proposed times, and the meeting once you pick one; they can’t answer.'
          )}
        </T>
      </View>
    </View>
  )
}
