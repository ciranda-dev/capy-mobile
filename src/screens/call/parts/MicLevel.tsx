import { View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Icon, T } from '../../../ui'
import { t } from '../../../i18n'

export function MicLevel({
  micOn,
  blocked,
  level,
  failed,
  unavailable,
  opened
}: {
  micOn: boolean
  blocked: boolean
  level: number
  failed: boolean
  unavailable: boolean
  opened: boolean
}) {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginTop: 10,
        marginHorizontal: 16,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 14,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border
      }}
      accessibilityRole='progressbar'
      accessibilityLabel={t('Microphone level')}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(level * 100) }}
    >
      <Icon
        name={micOn ? 'mic' : 'mic-off'}
        size={18}
        color={micOn && !failed && !unavailable ? theme.success : theme.danger}
      />
      <Levels level={micOn ? level : 0} />
      <T size={13} muted style={{ flex: 1 }} numberOfLines={2}>
        {unavailable
          ? t('Calls need a newer build of Capy')
          : blocked
            ? t('Capy can’t use the microphone. Allow it in Settings.')
            : !micOn
              ? t('You’ll join muted')
              : failed
                ? t("Couldn't open the microphone.")
                : opened
                  ? t('Say something to test your mic')
                  : t('Opening your microphone…')}
      </T>
    </View>
  )
}

const BARS = 11
function Levels({ level }: { level: number }) {
  const theme = useTheme()
  const lit = Math.round(Math.min(1, Math.max(0, level)) * BARS)
  return (
    <View
      style={{ flexDirection: 'row', gap: 2, alignItems: 'center', height: 18 }}
      accessibilityElementsHidden
    >
      {Array.from({ length: BARS }, (_, i) => (
        <View
          key={i}
          style={{
            width: 4,
            height: 14,
            borderRadius: 2,
            backgroundColor: i < lit ? theme.connGood : theme.borderStrong
          }}
        />
      ))}
    </View>
  )
}
