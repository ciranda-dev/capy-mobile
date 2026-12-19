// The platform's own date and time pickers (spec B10: "native date, time and length pickers"), as
// @react-native-community/datetimepicker's README shows them: on Android the imperative
// DateTimePickerAndroid.open() (the README's recommended way there), on iOS the component, here in
// a bottom sheet with Done. Values are wall-clock: the date YYYY-MM-DD and the time HH:MM as they
// read in the meeting's own zone, whatever zone this phone is in.
import { useEffect, useState } from 'react'
import { Platform, View } from 'react-native'
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { useTheme } from '../../../theme/theme'
import { Button, Sheet } from '../../../ui'
import { t } from '../../../i18n'
import { isoDate, localTime } from '../time'

export type WhenMode = 'date' | 'time'

function toDate(mode: WhenMode, value: string) {
  if (mode === 'date') {
    const [y, m, d] = value.split('-').map(Number)
    return new Date(y, m - 1, d, 12, 0)
  }
  const [h, mi] = value.split(':').map(Number)
  const at = new Date()
  at.setHours(h, mi, 0, 0)
  return at
}

function fromDate(mode: WhenMode, at: Date) {
  return mode === 'date' ? isoDate(at) : localTime(at)
}

// Android: opens the system dialog at once; iOS: the caller shows <WhenSheet/>
export function pickAndroid(
  mode: WhenMode,
  value: string,
  onPick: (value: string) => void,
  { minimum }: { minimum?: string } = {}
) {
  DateTimePickerAndroid.open({
    value: toDate(mode, value),
    mode, // 12 or 24 h: the phone's own setting (the README: decided by the locale and preferences)
    minimumDate: minimum ? toDate('date', minimum) : undefined,
    onChange: (event, picked) => {
      if (event.type === 'set' && picked) onPick(fromDate(mode, picked))
    }
  })
}

export function WhenSheet({
  mode,
  value,
  visible,
  minimum,
  onPick,
  onClose
}: {
  mode: WhenMode
  value: string
  visible: boolean
  minimum?: string
  onPick: (value: string) => void
  onClose: () => void
}) {
  const theme = useTheme()
  const [draft, setDraft] = useState(() => toDate(mode, value))
  useEffect(() => {
    if (visible) setDraft(toDate(mode, value))
  }, [visible, mode, value])
  if (Platform.OS !== 'ios') return null
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={{ alignItems: 'center' }}>
        <DateTimePicker
          value={draft}
          mode={mode}
          display={mode === 'date' ? 'inline' : 'spinner'}
          themeVariant={theme.isDark ? 'dark' : 'light'}
          accentColor={theme.accent}
          textColor={theme.text}
          minimumDate={minimum ? toDate('date', minimum) : undefined}
          onChange={(_, picked) => picked && setDraft(picked)}
          style={{ alignSelf: 'stretch' }}
        />
      </View>
      <Button
        label={t('Done')}
        kind='primary'
        wide
        onPress={() => {
          onPick(fromDate(mode, draft))
          onClose()
        }}
        style={{ marginTop: 8 }}
      />
    </Sheet>
  )
}
