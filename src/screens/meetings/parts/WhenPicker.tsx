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

export function pickAndroid(
  mode: WhenMode,
  value: string,
  onPick: (value: string) => void,
  { minimum }: { minimum?: string } = {}
) {
  DateTimePickerAndroid.open({
    value: toDate(mode, value),
    mode,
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
