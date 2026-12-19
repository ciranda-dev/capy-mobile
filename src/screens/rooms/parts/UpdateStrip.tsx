// The update above the rooms (the desktop's update-card.js, as the design's B1 draws it: a quiet card
// with the download mark, "Update ready v1.0.10 → v1.0.11", what a restart does, and Restart). The
// state is settings' (src/screens/settings/update.ts, the one OTA state): ready, applying, failed,
// and 'store' (the update needs a newer app from the store: minver-required). While it downloads it
// says nothing here, as a phone shouldn't nag.
import { Platform, View } from 'react-native'
import { Button, Icon, T } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { useUpdate, apply } from '../../settings/update'
import pkg from '../../../../package.json'

export function UpdateStrip() {
  const theme = useTheme()
  const update = useUpdate()
  if (update.state !== 'ready' && update.state !== 'applying' && update.state !== 'failed') {
    if (update.state !== 'store') return null
  }
  const from = 'v' + pkg.version
  const to = update.version ? 'v' + update.version.replace(/^v/, '') : null
  const store = update.state === 'store'
  const failed = update.state === 'failed'
  const title = store
    ? Platform.OS === 'ios'
      ? t('Update Capy from the App Store')
      : t('Update Capy from Google Play')
    : failed
      ? t('Update didn’t go in')
      : t('Update ready')
  const line = store
    ? t('This update needs a newer Capy than the one on this phone.')
    : failed
      ? update.error
        ? t(update.error)
        : t('Something went wrong. Try again.')
      : t('Takes a few seconds. Your rooms and messages stay where they are.')
  return (
    <View
      accessibilityLiveRegion='polite'
      style={{
        marginHorizontal: 16,
        marginTop: 12,
        borderRadius: 14,
        paddingVertical: 12,
        paddingHorizontal: 14,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border,
        flexDirection: 'row',
        gap: 12,
        alignItems: 'center'
      }}
    >
      <Icon name={failed ? 'warn' : 'download'} color={failed ? theme.warning : theme.accent} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14} lineHeight={20}>
          <T size={14} weight={700}>
            {title}
          </T>
          {!store && !failed && to ? (
            <T size={12} mono muted>
              {'  ' + from + ' → ' + to}
            </T>
          ) : null}
        </T>
        <T size={13} muted lineHeight={19}>
          {line}
        </T>
      </View>
      {store ? null : (
        <Button
          small
          kind='primary'
          label={update.state === 'applying' ? t('Restarting…') : t('Restart')}
          busy={false}
          disabled={update.state === 'applying'}
          onPress={apply}
        />
      )}
    </View>
  )
}
