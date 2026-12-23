import { useEffect, useState } from 'react'
import { Platform, Pressable, View } from 'react-native'
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker'
import { Button, CapyLogo, Chip, Icon, Input, Segmented, Sheet, T } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import * as bus from '../../worker/bus'
import { useMe } from '../../store/me'
import {
  MEETING,
  forAnHour,
  lastsNow,
  pick,
  untilLabel,
  untilTomorrow,
  useStatus,
  type Status
} from './status'
import { clearsAt, splitStatus, type Lasts } from './statusRules'

const MAX_STATUS = 80
const SUGGESTIONS: { emoji: string; text: () => string; lasts: Lasts }[] = [
  { emoji: MEETING, text: () => t('In a meeting'), lasts: '1h' },
  { emoji: '🚌', text: () => t('Commuting'), lasts: '30m' },
  { emoji: '🤒', text: () => t('Out sick'), lasts: 'today' },
  { emoji: '🌴', text: () => t('On vacation'), lasts: 'week' },
  { emoji: '🏡', text: () => t('Working remotely'), lasts: 'today' }
]
const EMOJIS = [
  '💬',
  '📅',
  '🍜',
  '☕',
  '🚌',
  '🏡',
  '🎧',
  '💻',
  '🤒',
  '🌴',
  '✈️',
  '🎉',
  '🎯',
  '🧘',
  '📚',
  '🔕'
]
type When = Lasts | 'keep' | 'custom'
const CLEARS: { value: When; label: () => string }[] = [
  { value: 'never', label: () => t('Don’t clear') },
  { value: '30m', label: () => t('30 minutes') },
  { value: '1h', label: () => t('1 hour') },
  { value: 'today', label: () => t('Today') },
  { value: 'week', label: () => t('This week') },
  { value: 'custom', label: () => t('Choose a date and time') }
]

const PICKS: { value: Status; label: () => string; line: () => string }[] = [
  { value: 'active', label: () => t('Active'), line: () => t('Others see you’re here') },
  { value: 'away', label: () => t('Away'), line: () => t('Others see you’re away') },
  {
    value: 'busy',
    label: () => t('Busy'),
    line: () => t('Others see you’re busy. Nothing notifies you, and calls ring silently')
  },
  {
    value: 'invisible',
    label: () => t('Invisible'),
    line: () =>
      t(
        'Others see you as not connected, with no typing or Seen. Your messages still go, and joining a call shows you in it'
      )
  }
]

const TIMED: Status[] = ['away', 'busy', 'invisible']

export function statusWord(now: string) {
  return now === 'busy'
    ? t('Busy')
    : now === 'away'
      ? t('Away')
      : now === 'invisible'
        ? t('Invisible')
        : t('Active')
}

export function StatusSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const theme = useTheme()
  const state = useStatus()
  const lasts = lastsNow(state)
  return (
    <Sheet visible={visible} onClose={onClose} scroll>
      <View style={{ paddingHorizontal: 4, paddingBottom: 8 }}>
        <T size={20} weight={700} accessibilityRole='header'>
          {t('Your status')}
        </T>
        <T size={14} muted style={{ marginTop: 4, marginBottom: 12 }}>
          {t('What people in your rooms see next to your name.')}
        </T>
        <StatusNote visible={visible} onSaved={onClose} />
        <View accessibilityRole='radiogroup' style={{ gap: 6 }}>
          {PICKS.map((item) => {
            const on = state.status === item.value
            const dot = item.value
            return (
              <View
                key={item.value}
                style={{
                  borderRadius: 16,
                  backgroundColor: on ? theme.surfaceSelected : 'transparent',
                  borderWidth: 1,
                  borderColor: on ? theme.accentBorder : 'transparent'
                }}
              >
                <Pressable
                  accessibilityRole='radio'
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={item.label() + ', ' + item.line()}
                  onPress={() => pick(item.value, item.value === state.status ? state.until : 0)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    minHeight: 56
                  }}
                >
                  <View>
                    <CapyLogo size={40} />
                    <View
                      style={{
                        position: 'absolute',
                        bottom: 0,
                        end: 0,
                        width: 13,
                        height: 13,
                        borderRadius: 7,
                        borderWidth: 2.5,
                        borderColor: on ? theme.surfaceSelected : theme.panel,
                        backgroundColor:
                          dot === 'busy'
                            ? theme.danger
                            : dot === 'away'
                              ? theme.warning
                              : dot === 'invisible'
                                ? on
                                  ? theme.surfaceSelected
                                  : theme.panel
                                : theme.success
                      }}
                    >
                      {dot === 'invisible' ? <HollowRing /> : null}
                    </View>
                  </View>
                  <View style={{ flex: 1 }}>
                    <T weight={600}>{item.label()}</T>
                    <T size={13} muted>
                      {item.line()}
                    </T>
                  </View>
                  {on ? <Icon name='check' size={20} color={theme.accent} /> : null}
                </Pressable>
                {on && TIMED.includes(item.value) ? (
                  <View style={{ paddingBottom: 12, gap: 6 }}>
                    <T
                      size={12}
                      weight={600}
                      color={theme.text4}
                      style={{
                        marginHorizontal: 16,
                        textTransform: 'uppercase',
                        letterSpacing: 1.2
                      }}
                    >
                      {t('Lasts')}
                    </T>
                    <Segmented
                      value={lasts}
                      onChange={(value) =>
                        pick(
                          item.value,
                          value === 'hour'
                            ? forAnHour()
                            : value === 'tomorrow'
                              ? untilTomorrow()
                              : 0,
                          value as 'forever' | 'hour' | 'tomorrow'
                        )
                      }
                      options={[
                        { value: 'forever', label: t('Until I change it') },
                        { value: 'hour', label: t('For 1 hour') },
                        { value: 'tomorrow', label: t('Until tomorrow') }
                      ]}
                      style={{ marginHorizontal: 12 }}
                    />
                  </View>
                ) : null}
              </View>
            )
          })}
        </View>
      </View>
    </Sheet>
  )
}

function HollowRing() {
  const theme = useTheme()
  return (
    <View
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        start: 0,
        end: 0,
        borderRadius: 7,
        borderWidth: 2,
        borderColor: theme.text4
      }}
    />
  )
}

function StatusNote({ visible, onSaved }: { visible: boolean; onSaved: () => void }) {
  const theme = useTheme()
  const { me } = useMe()
  const over = !!me?.clears && me.clears <= Date.now()
  const saved = over ? '' : me?.status || ''
  const savedClears = saved ? Number(me?.clears) || 0 : 0
  const [emoji, setEmoji] = useState('')
  const [text, setText] = useState('')
  const [when, setWhen] = useState<When>('never')
  const [day, setDay] = useState(() => new Date(Date.now() + 60 * 60 * 1000))
  const [choosing, setChoosing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    if (!visible) return
    const split = splitStatus(saved)
    setEmoji(split.emoji)
    setText(split.text)
    setWhen(savedClears > Date.now() ? 'keep' : 'never')
    setChoosing(false)
    setProblem(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  const status = (emoji ? emoji + ' ' + text.trim() : text.trim()).trim()
  const clears = !status
    ? 0
    : when === 'keep'
      ? savedClears
      : when === 'custom'
        ? day.getTime()
        : clearsAt(when)
  const fits = status.length <= MAX_STATUS
  const later = clears === 0 || clears > Date.now()
  const changed = status !== saved || clears !== savedClears
  const options =
    savedClears > Date.now()
      ? [{ value: 'keep' as When, label: () => untilLabel(savedClears) }, ...CLEARS]
      : CLEARS

  function chooseDay() {
    setProblem(null)
    if (Platform.OS === 'ios') return setWhen('custom')
    DateTimePickerAndroid.open({
      value: day,
      mode: 'date',
      minimumDate: new Date(),
      onChange: (event, date) => {
        if (event.type !== 'set' || !date) return
        DateTimePickerAndroid.open({
          value: date,
          mode: 'time',
          onChange: (next, time) => {
            if (next.type !== 'set' || !time) return
            setDay(time)
            setWhen('custom')
          }
        })
      }
    })
  }

  async function save() {
    if (!me || saving || !changed || !fits || !later) return
    setSaving(true)
    const done = Promise.race([
      bus.once(
        (message) =>
          message.type === 'identity' && message.state === 'ready' && message.me?.status === status,
        20000
      ),
      bus.once((message) => message.type === 'error' && message.request === 'set-profile', 20000)
    ])
    bus.send({ type: 'set-profile', name: me.name, look: me.look, status, clears })
    const result = await done.catch(() => ({
      type: 'error',
      message: 'Something went wrong. Try again.'
    }))
    setSaving(false)
    if (result.type === 'error') {
      setProblem(t(String(result.message || 'Something went wrong. Try again.')))
      return
    }
    onSaved()
  }

  return (
    <View
      style={{
        gap: 10,
        paddingBottom: 16,
        marginBottom: 12,
        borderBottomWidth: 1,
        borderColor: theme.border
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Choose an emoji')}
          accessibilityState={{ expanded: choosing }}
          onPress={() => setChoosing(!choosing)}
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.surface2
          }}
        >
          {emoji ? <T size={22}>{emoji}</T> : <Icon name='smile' size={20} color={theme.text3} />}
        </Pressable>
        <View style={{ flex: 1 }}>
          <Input
            value={text}
            onChangeText={(value) => {
              setText(value)
              setProblem(null)
            }}
            maxLength={MAX_STATUS - (emoji ? emoji.length + 1 : 0)}
            placeholder={t('What’s your status?')}
            accessibilityLabel={t('Status')}
            right={
              emoji || text ? (
                <Pressable
                  accessibilityRole='button'
                  accessibilityLabel={t('Clear status')}
                  hitSlop={8}
                  onPress={() => {
                    setEmoji('')
                    setText('')
                  }}
                >
                  <Icon name='x' size={16} color={theme.text3} />
                </Pressable>
              ) : null
            }
          />
        </View>
      </View>
      {choosing ? (
        <View
          accessibilityLabel={t('Emoji')}
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            padding: 6,
            borderRadius: 14,
            backgroundColor: theme.surface2
          }}
        >
          {EMOJIS.map((char) => (
            <Pressable
              key={char}
              accessibilityRole='button'
              accessibilityLabel={char}
              onPress={() => {
                setEmoji(char)
                setChoosing(false)
              }}
              style={{ width: '12.5%', height: 40, alignItems: 'center', justifyContent: 'center' }}
            >
              <T size={22}>{char}</T>
            </Pressable>
          ))}
        </View>
      ) : null}
      {!emoji && !text ? (
        <View>
          {SUGGESTIONS.map((item) => (
            <Pressable
              key={item.emoji}
              accessibilityRole='button'
              onPress={() => {
                setEmoji(item.emoji)
                setText(item.text())
                setWhen(item.lasts)
              }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 44,
                paddingHorizontal: 8,
                borderRadius: 12,
                backgroundColor: pressed ? theme.rowPressed : 'transparent'
              })}
            >
              <T size={20}>{item.emoji}</T>
              <T style={{ flex: 1 }}>{item.text()}</T>
              <T size={13} faint>
                {CLEARS.find((choice) => choice.value === item.lasts)?.label()}
              </T>
            </Pressable>
          ))}
        </View>
      ) : null}
      <T
        size={12}
        weight={600}
        color={theme.text4}
        style={{ textTransform: 'uppercase', letterSpacing: 1.2 }}
      >
        {t('Clear after')}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {options.map((choice) => (
          <Chip
            key={choice.value}
            label={choice.label()}
            kind={when === choice.value ? 'accent' : undefined}
            onPress={() => {
              setProblem(null)
              if (choice.value === 'custom') chooseDay()
              else setWhen(choice.value)
            }}
          />
        ))}
      </View>
      {when === 'custom' ? (
        Platform.OS === 'ios' ? (
          <DateTimePicker
            value={day}
            mode='datetime'
            display='compact'
            minimumDate={new Date()}
            themeVariant={theme.isDark ? 'dark' : 'light'}
            accentColor={theme.accent}
            onChange={(_, picked) => picked && setDay(picked)}
            style={{ alignSelf: 'flex-start' }}
          />
        ) : (
          <T size={13} muted onPress={chooseDay}>
            {untilLabel(day.getTime())}
          </T>
        )
      ) : null}
      <T size={12} faint>
        {t('With no status, people see {meeting} while you’re in a call or a calendar event.', {
          meeting: MEETING + ' ' + t('In a meeting')
        })}
      </T>
      {problem || !later || !fits ? (
        <T size={13} color={theme.danger} accessibilityLiveRegion='polite'>
          {problem ||
            (fits
              ? t('Pick a time still to come')
              : t('Status must be at most {count} characters', { count: MAX_STATUS }))}
        </T>
      ) : null}
      <Button
        label={saving ? t('Saving…') : t('Save')}
        kind='primary'
        onPress={save}
        disabled={saving || !changed || !fits || !later}
      />
    </View>
  )
}
