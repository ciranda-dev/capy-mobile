// Your status (10.7), the desktop's picker (views/chat/status.js) as a bottom sheet: Active, Away,
// Busy or (1.0.12) Invisible, only what you pick (never worked out on its own), each Capy's face
// wearing the dot others see by your name (Invisible's a hollow grey ring: only you see it, others
// see no dot), its name and what it does; the picked row is tinted with a check, and for Away,
// Busy and Invisible "Lasts" sits inside it (Until I change it, For 1 hour, Until tomorrow).
// Opened from your avatar on Rooms (rooms area) and in Settings. The worker keeps the pick; the
// sheet follows what it says (status.ts).
import { Pressable, View } from 'react-native'
import { CapyLogo, Icon, Segmented, Sheet, T } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { forAnHour, lastsNow, pick, untilTomorrow, useStatus, type Status } from './status'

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

// What the status says, in a word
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

// Invisible's dot: a hollow grey ring inside the dot's border (the desktop's inset ring)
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
