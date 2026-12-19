/* global __DEV__ */
// About, the desktop's views/settings/about.js on a phone: the version and the update (updates
// arrive peer to peer on their own, update.ts: Restart applies one; a version that needs a newer
// native build says to update from the App Store or Google Play, the Pear docs' minver gate), help
// that opens the other pages, and the website's Terms of Use and Privacy Policy in the browser
// (src/legal.ts). The desktop's install facts (where the app is, stalls, the restart by itself)
// and its keyboard shortcuts are desktop machinery (spec §2), so they aren't here.
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { Button, CapyLogo, Cell, Chip, Group, GroupHeader, T } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { hasLegal, openLegal } from '../../legal'
import pkg from '../../../package.json'
import { apply, useUpdate } from './update'
import { Note, Page } from './parts/Page'
import { Tallest, Widest } from './parts/Fit'

export default function About() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const update = useUpdate()
  const store = theme.ios ? t('Update Capy from the App Store') : t('Update Capy from Google Play')
  const line =
    update.state === 'updating'
      ? t('Downloading an update…')
      : update.state === 'ready'
        ? t('An update is ready.')
        : update.state === 'applying'
          ? t('Updating…')
          : update.state === 'failed'
            ? t('The update didn’t install. Try again.')
            : update.state === 'store'
              ? t('A new version needs a newer Capy than this one.') + ' ' + store + '.'
              : // nothing confirms a check on a phone, and a dev build has updates off (P13)
                __DEV__
                ? t('Updates are off in this copy of Capy.')
                : t('Not checked yet. Capy looks for new versions by itself.')
  const pill =
    update.state === 'ready' || update.state === 'applying' ? (
      <Chip label={t('Update ready')} kind='accent' small />
    ) : update.state === 'failed' ? (
      <Chip label={t('Update failed')} kind='warn' small />
    ) : update.state === 'store' ? (
      <Chip label={t('Update waiting')} kind='warn' small />
    ) : (
      <Chip label={__DEV__ ? t('Updates off') : t('Not checked yet')} small />
    )
  const go = (name: string) => () => navigation.navigate(name)

  return (
    <Page title={t('About')}>
      <View style={{ alignItems: 'center', gap: 8, paddingTop: 6, paddingHorizontal: 20 }}>
        <CapyLogo size={84} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T size={30} weight={800}>
            Capy
          </T>
          <View>
            <Chip label={'v' + pkg.version} kind='accent' mono small />
          </View>
        </View>
        <T size={14.5} muted align='center'>
          {t('Private meeting rooms, with no accounts. Your 24 words are you.')}
        </T>
        <View>{pill}</View>
      </View>

      <GroupHeader>{t('Updates')}</GroupHeader>
      <Group>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            minHeight: 52,
            paddingVertical: theme.android ? 14 : 12,
            paddingHorizontal: theme.android ? 20 : 16,
            backgroundColor: theme.ios ? theme.surface : 'transparent'
          }}
        >
          <View style={{ flex: 1 }}>
            <Tallest
              shown={0}
              variants={[
                <T
                  key='now'
                  size={14}
                  color={
                    update.state === 'failed' || update.state === 'store'
                      ? theme.warning
                      : theme.text2
                  }
                  accessibilityLiveRegion='polite'
                >
                  {line}
                </T>,
                <T key='long' size={14}>
                  {t('A new version needs a newer Capy than this one.') + ' ' + store + '.'}
                </T>
              ]}
            />
            {update.version && (update.state === 'ready' || update.state === 'applying') ? (
              <T size={12} mono faint>
                {'v' + pkg.version + ' → v' + update.version}
              </T>
            ) : null}
          </View>
          {update.state === 'ready' || update.state === 'applying' || update.state === 'failed' ? (
            <Widest
              shown={update.state === 'applying' ? 1 : update.state === 'failed' ? 2 : 0}
              variants={[
                <Button key='a' small kind='primary' label={t('Restart')} onPress={apply} />,
                <Button key='b' small kind='primary' label={t('Updating…')} disabled />,
                <Button key='c' small kind='primary' label={t('Try again')} onPress={apply} />
              ]}
            />
          ) : null}
        </View>
      </Group>
      <Note style={{ marginTop: 8 }} size={12.5}>
        {t(
          'Updates come peer to peer from Capy’s own network, with no update server. Changes to the app itself come from the store.'
        )}
      </Note>

      <GroupHeader>{t('Get help')}</GroupHeader>
      <Group>
        <Cell
          icon='shield'
          title={t('How Capy keeps you private')}
          subtitle={t('What your rooms can see, and the lock.')}
          chevron
          onPress={go('settings.Privacy')}
        />
        <Cell
          icon='key'
          title={t('Your 24 words')}
          subtitle={t('See them, or test your paper backup.')}
          chevron
          onPress={go('settings.Recovery')}
        />
        <Cell
          icon='device'
          title={t('Your devices')}
          subtitle={t('Where this identity is logged in.')}
          chevron
          onPress={go('settings.Devices')}
        />
        {hasLegal ? (
          <Cell
            icon='globe'
            title={t('Terms of Use')}
            subtitle={t('On Capy’s website, in your browser.')}
            chevron
            onPress={() => openLegal('terms')}
          />
        ) : null}
        {hasLegal ? (
          <Cell
            icon='lock'
            title={t('Privacy Policy')}
            subtitle={t('What stays on your devices, and what peers can see.')}
            chevron
            onPress={() => openLegal('privacy')}
          />
        ) : null}
      </Group>
      <T size={12.5} faint align='center' style={{ marginTop: 20 }}>
        {t('Made by Ciranda')}
      </T>
    </Page>
  )
}
