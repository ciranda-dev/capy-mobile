import { useMemo, useRef, useState } from 'react'
import { Linking, Platform, Pressable, SectionList, View } from 'react-native'
import { useRoute } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, EmptyState, Icon, Input, Screen, T, TopBar } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'

type Item = {
  id: string
  name: string
  version?: string
  license: string
  copyright?: string[]
  url?: string
  in?: string[]
  source?: string
  notice?: string
  note?: string
  by?: string
  builtWith?: string
  models?: string[]
  platforms?: string[]
  texts: string[]
}
type Notices = {
  app: { tarball: string; sourceAt: string }
  sections: { id: string; items: Item[] }[]
  texts: Record<string, { name: string; text: string }>
}

const TITLES: Record<string, () => string> = {
  capy: () => t('Capy'),
  lgpl: () => t('LGPL libraries and their source'),
  native: () => t('Native libraries'),
  ios: () => t('iOS libraries'),
  android: () => t('Android libraries'),
  google: () => t('Google’s libraries on Android, under Google’s terms'),
  npm: () => t('npm packages'),
  code: () => t('Templates and ported code'),
  data: () => t('Data'),
  included: () => t('Included with Capy: code, models and pictures'),
  models: () => t('AI models (downloaded when you ask, not part of Capy)')
}

const countOf = (count: number) =>
  count === 1 ? t('1 component') : t('{count} components', { count })

const wordsOf = (item: Item) =>
  [item.name, item.version, item.license, item.by, ...(item.in || [])].join(' ').toLowerCase()

export default function Licenses() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const focus = String((useRoute() as any).params?.focus || '')
  const notices = useMemo(() => require('./licenses.json') as Notices, [])
  const sections = useMemo(
    () =>
      notices.sections.map((section) => ({
        id: section.id,
        all: section.items
          .filter((item) => !item.platforms || item.platforms.includes(Platform.OS))
          .map((item) => ({ item, words: wordsOf(item) }))
      })),
    [notices]
  )
  const target = sections
    .flatMap((section) => section.all.map((entry) => entry.item))
    .find((item) => item.id === focus || item.models?.includes(focus))
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(() => new Set(target ? [target.id] : []))
  const toggle = (key: string) =>
    setOpen((before) => {
      const next = new Set(before)
      if (!next.delete(key)) next.add(key)
      return next
    })
  const words = query.trim().toLowerCase()
  const shown = sections
    .map((section) => ({
      id: section.id,
      data: section.all.filter((entry) => !words || entry.words.includes(words)).map((e) => e.item)
    }))
    .filter((section) => section.data.length)
  const total = shown.reduce((sum, section) => sum + section.data.length, 0)

  const list = useRef<SectionList<Item, { id: string; data: Item[] }>>(null)
  const tries = useRef(0)
  const reveal = () => {
    const sectionIndex = shown.findIndex((section) => section.data.includes(target as Item))
    if (sectionIndex < 0) return
    const itemIndex = shown[sectionIndex].data.indexOf(target as Item)
    list.current?.scrollToLocation({ sectionIndex, itemIndex, viewOffset: 44, animated: false })
  }

  const header = (
    <View style={{ paddingHorizontal: 20, gap: 10, paddingBottom: 6 }}>
      <T size={14.5} color={theme.text2}>
        {t(
          'Capy is open-source software, © 2026 Ciranda, under the AGPL-3.0-only. It includes the open-source components below, each under its own license, and nothing in Capy’s license limits what those licenses let you do.'
        )}
      </T>
      <T size={13.5} muted>
        {t(
          'Capy uses libraries from the FFmpeg project under the LGPLv2.1. The source code of every LGPL library in this version, with how each was built, is {file}, attached to this version’s release.',
          { file: notices.app.tarball }
        )}
      </T>
      <View style={{ alignItems: 'flex-start' }}>
        <Button
          small
          kind='quiet'
          icon='globe'
          label={t('Open the release page')}
          accessibilityHint={t('Opens in your browser')}
          onPress={() => Linking.openURL(notices.app.sourceAt).catch(() => {})}
        />
      </View>
      <T size={12.5} faint>
        {t('The licenses and their notes are in English, as their authors wrote them.')}
      </T>
      <Input
        icon='search'
        value={query}
        onChangeText={setQuery}
        placeholder={t('Search the components')}
        accessibilityLabel={t('Search the components')}
        returnKeyType='search'
        autoCorrect={false}
        autoCapitalize='none'
        style={{ marginTop: 6 }}
        right={
          query ? (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={t('Clear')}
              onPress={() => setQuery('')}
              hitSlop={10}
            >
              <Icon name='x' size={16} color={theme.text3} />
            </Pressable>
          ) : undefined
        }
      />
      <T size={13} muted accessibilityLiveRegion='polite'>
        {words && !total
          ? t('Nothing here matches “{query}”', { query: query.trim() })
          : countOf(total)}
      </T>
    </View>
  )

  return (
    <Screen>
      <TopBar title={t('Open-source licenses')} back={focus ? t('Notes & AI') : t('About')} />
      {sections.length ? (
        <SectionList
          ref={list}
          sections={shown}
          extraData={open}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={header}
          stickySectionHeadersEnabled
          keyboardShouldPersistTaps='handled'
          keyboardDismissMode='on-drag'
          initialNumToRender={20}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          onLayout={() => target && !tries.current++ && reveal()}
          onScrollToIndexFailed={(info) => {
            if (++tries.current > 10) return
            list.current
              ?.getScrollResponder()
              ?.scrollTo({ y: info.averageItemLength * info.index, animated: false })
            setTimeout(reveal, 60)
          }}
          renderSectionHeader={({ section }) => (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                paddingTop: 18,
                paddingBottom: 6,
                paddingHorizontal: 20,
                backgroundColor: theme.bg
              }}
            >
              <T
                size={12}
                weight={600}
                color={theme.text4}
                accessibilityRole='header'
                style={{ flex: 1, letterSpacing: 1.2, textTransform: 'uppercase' }}
              >
                {TITLES[section.id]?.() || section.id}
              </T>
              <T size={12} mono faint>
                {String(section.data.length)}
              </T>
            </View>
          )}
          renderItem={({ item, index, section }) => (
            <Row
              item={item}
              texts={notices.texts}
              open={open}
              toggle={toggle}
              first={index === 0}
              last={index === section.data.length - 1}
            />
          )}
        />
      ) : (
        <EmptyState title={t('This copy of Capy has no list of its licenses.')} />
      )}
    </Screen>
  )
}

function Row({
  item,
  texts,
  open,
  toggle,
  first,
  last
}: {
  item: Item
  texts: Notices['texts']
  open: Set<string>
  toggle: (key: string) => void
  first: boolean
  last: boolean
}) {
  const theme = useTheme()
  const opened = open.has(item.id)
  const radius = theme.ios ? 16 : 0
  const line = (label: string, value: string | undefined, link?: string) =>
    value ? (
      <View key={label + value} style={{ flexDirection: 'row', gap: 8 }}>
        {label ? (
          <T size={13} weight={600} muted style={{ minWidth: 56 }}>
            {label}
          </T>
        ) : null}
        <T
          size={13}
          color={link ? theme.accent : theme.text2}
          style={{ flex: 1 }}
          onPress={link ? () => Linking.openURL(link).catch(() => {}) : undefined}
          accessibilityRole={link ? 'link' : undefined}
          accessibilityHint={link ? t('Opens in your browser') : undefined}
        >
          {value}
        </T>
      </View>
    ) : null
  const source = item.source ? /^https:\/\/\S+/.exec(item.source)?.[0].replace(/\.git$/, '') : ''
  return (
    <View
      style={
        theme.ios
          ? {
              marginHorizontal: 16,
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderLeftWidth: 1,
              borderRightWidth: 1,
              borderTopWidth: 1,
              borderBottomWidth: last ? 1 : 0,
              borderTopLeftRadius: first ? radius : 0,
              borderTopRightRadius: first ? radius : 0,
              borderBottomLeftRadius: last ? radius : 0,
              borderBottomRightRadius: last ? radius : 0,
              overflow: 'hidden'
            }
          : { borderTopWidth: first ? 0 : 1, borderColor: theme.border }
      }
    >
      <Pressable
        accessibilityRole='button'
        accessibilityState={{ expanded: opened }}
        accessibilityLabel={[item.name, item.version, item.license].filter(Boolean).join(', ')}
        onPress={() => toggle(item.id)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: 52,
          paddingVertical: 10,
          paddingHorizontal: theme.android ? 20 : 16,
          backgroundColor: pressed ? theme.rowPressed : 'transparent'
        })}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <T weight={600} numberOfLines={opened ? undefined : 1}>
            {item.name + (item.version ? '  ' : '')}
            {item.version ? (
              <T size={12.5} mono muted>
                {item.version}
              </T>
            ) : null}
          </T>
          <T size={13} muted numberOfLines={opened ? undefined : 1}>
            {item.license}
          </T>
        </View>
        <Icon name={opened ? 'chev-d' : 'chev-r'} size={18} color={theme.text4} />
      </Pressable>
      {opened ? (
        <View
          style={{
            gap: 6,
            paddingBottom: 14,
            paddingHorizontal: theme.android ? 20 : 16
          }}
        >
          {item.builtWith ? (
            <T size={13} weight={700}>
              {item.builtWith}
            </T>
          ) : null}
          {line(t('By'), item.by)}
          {(item.copyright || []).map((copyright) => line('', copyright))}
          {(item.in || []).map((place) => line(t('Inside'), place))}
          {line(t('Source'), item.source, source || undefined)}
          {line(t('Notice'), item.notice)}
          {item.note ? (
            <T size={13} color={theme.text2}>
              {item.note}
            </T>
          ) : null}
          {item.url?.startsWith('https://') ? line('', item.url.slice(8), item.url) : null}
          {item.texts.map((id) => (
            <LicenseText
              key={id}
              entry={texts[id]}
              opened={open.has(item.id + ' ' + id)}
              onPress={() => toggle(item.id + ' ' + id)}
            />
          ))}
        </View>
      ) : null}
    </View>
  )
}

function LicenseText({
  entry,
  opened,
  onPress
}: {
  entry: { name: string; text: string }
  opened: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <View style={{ borderRadius: 10, backgroundColor: theme.surface2, overflow: 'hidden' }}>
      <Pressable
        accessibilityRole='button'
        accessibilityState={{ expanded: opened }}
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          minHeight: 40,
          paddingHorizontal: 12,
          backgroundColor: pressed ? theme.rowPressed : 'transparent'
        })}
      >
        <Icon name='doc' size={15} color={theme.text3} />
        <T size={13} weight={600} style={{ flex: 1 }}>
          {entry.name}
        </T>
        <Icon name={opened ? 'chev-d' : 'chev-r'} size={16} color={theme.text4} />
      </Pressable>
      {opened ? (
        <T
          size={11.5}
          mono
          selectable
          color={theme.text2}
          style={{
            paddingHorizontal: 12,
            paddingBottom: 12,
            textAlign: 'left',
            writingDirection: 'ltr'
          }}
        >
          {entry.text}
        </T>
      ) : null}
    </View>
  )
}
