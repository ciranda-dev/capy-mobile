import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../theme/theme'
import { lang, t } from '../i18n'
import { T } from './Text'
import { Icon } from './Icon'
import { IconButton } from './Button'
import { usePref } from '../screens/settings/prefs'
import { faster, stop, toggle, useReadAloud } from '../ai/readAloud'
import { speedOf } from '../ai/voices'

export function ReadAloudBar() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { reading } = useReadAloud()
  const rate = speedOf(usePref('readAloudSpeed'))
  if (!reading) return null
  const speed = new Intl.NumberFormat(lang).format(rate) + '×'
  const status =
    reading.state === 'failed'
      ? reading.failed
      : reading.state === 'preparing'
        ? t('Getting the voice ready…')
        : reading.state === 'paused'
          ? t('Paused')
          : t('Reading aloud')
  return (
    <View
      accessibilityLabel={t('Read aloud')}
      style={{
        position: 'absolute',
        top: insets.top + 56,
        start: 12,
        end: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingVertical: 8,
        paddingStart: 10,
        paddingEnd: 4,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: theme.borderStrong,
        backgroundColor: theme.surfaceRaised,
        shadowColor: '#000',
        shadowOpacity: 0.25,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
        elevation: 8
      }}
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 16,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.accentSoft
        }}
      >
        <Icon name='speaker' size={18} color={theme.accent} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14} weight={600} numberOfLines={1}>
          {reading.what}
        </T>
        <T
          size={12}
          color={reading.state === 'failed' ? theme.danger : theme.text3}
          accessibilityLiveRegion='polite'
        >
          {status}
        </T>
      </View>
      {reading.state === 'failed' ? null : (
        <IconButton
          name={reading.state === 'paused' ? 'play' : 'pause'}
          variant='accent'
          size={36}
          disabled={reading.state === 'preparing'}
          label={reading.state === 'paused' ? t('Resume') : t('Pause')}
          onPress={toggle}
        />
      )}
      <T
        size={13}
        mono
        accessibilityRole='button'
        accessibilityLabel={t('Reading speed {speed}: faster', { speed })}
        onPress={faster}
        style={{ paddingHorizontal: 8, paddingVertical: 8 }}
      >
        {speed}
      </T>
      <IconButton name='x' size={36} label={t('Stop reading')} onPress={stop} />
    </View>
  )
}
