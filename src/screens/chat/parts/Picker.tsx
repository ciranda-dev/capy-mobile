// The picker (the desktop's picker.js, S7), in the keyboard's place under the composer: Emoji (all of
// Unicode's, offline, in the skin tone picked here once and kept on this phone, recent ones first),
// Capy (10.12: one of Capy's own emoji goes in as its name, `:capy-laugh:`, which every Capy draws),
// GIFs (9.5: from this phone's photos, sent as files, and the ones you sent before; no web search)
// and Stickers (10.13: the capybara you pick goes at once). For a reaction it shows Emoji and Capy
// only, and a pick closes it.
import { useMemo, useRef, useState } from 'react'
import { FlatList, Image, Pressable, ScrollView, TextInput, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { t } from '../../../i18n'
import * as settings from '../../../store/settings'
import { Icon, T } from '../../../ui'
import { CATEGORIES, searchEmoji, nameOf as emojiName, toneOf } from '../data/emoji'
import { CAPY, searchCapy, capyToken, nameOf as capyName } from '../data/capy'
import { PACKS, STICKERS } from '../data/stickers'
import { CapyArt, StickerArt } from './Art'
import { recentGifs, type RecentGif } from '../lib/gifs'

export type PickerTab = 'Emoji' | 'Capy' | 'GIFs' | 'Stickers'
const COLUMNS = 8
const RECENT_MAX = 16
const TONES = ['👋', '👋🏻', '👋🏼', '👋🏽', '👋🏾', '👋🏿']
const TONE_NAMES = [
  'Default skin tone',
  'Light skin tone',
  'Medium-light skin tone',
  'Medium skin tone',
  'Medium-dark skin tone',
  'Dark skin tone'
]
const SHELF_ICONS = ['😀', '👋', '🐵', '🍇', '🎃', '🌍', '👓', '🏧', '🏁', '🔥']

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

type Row = { key: string; title?: string; chars?: string[] }

function rowsOf(title: string, chars: string[], key: string): Row[] {
  const rows: Row[] = [{ key: key + '-h', title }]
  for (let i = 0; i < chars.length; i += COLUMNS) {
    rows.push({ key: key + '-' + i, chars: chars.slice(i, i + COLUMNS) })
  }
  return rows
}

export function Picker({
  height,
  react = false,
  gifs = true,
  initialTab = 'Emoji',
  onPick,
  onSticker,
  onPickGifs,
  onRecentGif
}: {
  height: number
  react?: boolean // a reaction: Emoji and Capy only
  gifs?: boolean // the room takes GIFs (not a secure one, not a thread)
  initialTab?: PickerTab
  onPick: (text: string) => void // an emoji, or a Capy emoji's token (`:capy-…:`, or `capy:…` to react)
  onSticker?: (sticker: { id: string; label: string }) => void
  onPickGifs?: () => void
  onRecentGif?: (gif: RecentGif) => void
}) {
  const theme = useTheme()
  const tabs: PickerTab[] = react
    ? ['Emoji', 'Capy']
    : (['Emoji', 'Capy', 'GIFs', 'Stickers'] as PickerTab[]).filter((tab) => gifs || tab !== 'GIFs')
  const [tab, setTab] = useState<PickerTab>(tabs.includes(initialTab) ? initialTab : 'Emoji')
  const [query, setQuery] = useState('')
  const [tone, setTone] = useState<number>(Number(settings.get('emojiTone')) || 0)
  const [pack, setPack] = useState(PACKS[0]?.name)
  const recent: string[] = settings.get('recentEmoji') || []

  const pickEmoji = (char: string) => {
    settings.set(
      'recentEmoji',
      [char, ...recent.filter((item) => item !== char)].slice(0, RECENT_MAX)
    )
    onPick(char)
  }

  const emojiRows = useMemo(() => {
    if (tab !== 'Emoji') return []
    const q = query.trim()
    if (q) {
      const found = searchEmoji(q).map((item: any) => toneOf(item.char, tone))
      return found.length
        ? rowsOf(t('Results'), found, 'r')
        : [{ key: 'none', title: t('No emoji for “{query}”.', { query: q }) }]
    }
    return [
      ...(recent.length ? rowsOf(t('Recent'), recent.slice(0, COLUMNS), 'recent') : []),
      ...CATEGORIES.flatMap((category: any, i: number) =>
        rowsOf(
          t(category.name),
          category.emoji.map((item: any) => toneOf(item.char, tone)),
          'c' + i
        )
      )
    ]
  }, [tab, query, tone, recent])

  const emojiList = useRef<FlatList<Row>>(null)
  const cell = Math.floor(100 / COLUMNS) + '%'

  const search = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        height: 38,
        marginHorizontal: 12,
        marginBottom: 8,
        paddingHorizontal: 12,
        borderRadius: theme.android ? 19 : 10,
        backgroundColor: theme.surface2
      }}
    >
      <Icon name='search' size={16} color={theme.text3} />
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={
          tab === 'Emoji'
            ? t('Search emoji')
            : tab === 'Capy'
              ? t('Search Capy')
              : tab === 'GIFs'
                ? t('Search your recent GIFs')
                : t('Search stickers')
        }
        placeholderTextColor={theme.text4}
        accessibilityLabel={t('Search')}
        autoCorrect={false}
        style={{ flex: 1, color: theme.text, fontFamily: fonts[400], fontSize: 15, padding: 0 }}
      />
    </View>
  )

  // each tab's list has a key of its own: React Native refuses a FlatList whose numColumns changes,
  // and the tabs' lists sit in the same place (switching from Emoji to Stickers crashed the app)
  let body = null
  if (tab === 'Emoji') {
    body = (
      <>
        {!query.trim() ? (
          <View
            style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12 }}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 2 }}
            >
              {CATEGORIES.map((category: any, i: number) => (
                <Pressable
                  key={i}
                  accessibilityRole='button'
                  accessibilityLabel={t(category.name)}
                  onPress={() => {
                    const index = emojiRows.findIndex((row) => row.key === 'c' + i + '-h')
                    if (index >= 0) emojiList.current?.scrollToIndex({ index, animated: false })
                  }}
                  style={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}
                >
                  <T size={18}>{SHELF_ICONS[i] || '🔥'}</T>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
        <FlatList
          key='emoji'
          ref={emojiList}
          data={emojiRows}
          keyExtractor={(row) => row.key}
          initialNumToRender={12}
          windowSize={7}
          keyboardShouldPersistTaps='handled'
          onScrollToIndexFailed={() => {}}
          getItemLayout={(_, index) => {
            // headers and rows are both 40 high, so a shelf is reached by its index
            return { length: 40, offset: 40 * index, index }
          }}
          renderItem={({ item }) =>
            item.title ? (
              <View
                style={{
                  height: 40,
                  justifyContent: 'flex-end',
                  paddingHorizontal: 14,
                  paddingBottom: 6
                }}
              >
                <T size={11} weight={700} mono color={theme.text3} style={{ letterSpacing: 0.8 }}>
                  {item.title.toUpperCase()}
                </T>
              </View>
            ) : (
              <View style={{ height: 40, flexDirection: 'row', paddingHorizontal: 8 }}>
                {item.chars!.map((char) => (
                  <Pressable
                    key={char}
                    accessibilityRole='button'
                    accessibilityLabel={emojiName(char) || char}
                    onPress={() => pickEmoji(char)}
                    style={({ pressed }) => ({
                      width: cell as any,
                      height: 40,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: 10,
                      backgroundColor: pressed ? theme.surface2 : 'transparent'
                    })}
                  >
                    <T size={26} lineHeight={32}>
                      {char}
                    </T>
                  </Pressable>
                ))}
              </View>
            )
          }
        />
        <View
          accessibilityLabel={t('Skin tone')}
          style={{ flexDirection: 'row', justifyContent: 'center', gap: 4, paddingVertical: 4 }}
        >
          {TONES.map((swatch, index) => (
            <Pressable
              key={index}
              accessibilityRole='button'
              accessibilityLabel={t(TONE_NAMES[index])}
              accessibilityState={{ selected: tone === index }}
              onPress={() => {
                settings.set('emojiTone', index)
                setTone(index)
              }}
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: tone === index ? theme.accentSoft : 'transparent'
              }}
            >
              <T size={18}>{swatch}</T>
            </Pressable>
          ))}
        </View>
      </>
    )
  } else if (tab === 'Capy') {
    const q = query.trim()
    const items: any[] = q ? searchCapy(q) : CAPY
    body =
      items.length === 0 ? (
        <T size={14} muted style={{ padding: 16 }}>
          {t('No Capy for “{query}”.', { query: q })}
        </T>
      ) : (
        <FlatList
          key='capy'
          data={items}
          numColumns={6}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps='handled'
          contentContainerStyle={{ paddingHorizontal: 8 }}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={capyName(item.id)}
              onPress={() => onPick(react ? 'capy:' + item.id : capyToken(item.id))}
              style={({ pressed }) => ({
                width: '16.66%',
                height: 58,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 12,
                backgroundColor: pressed ? theme.surface2 : 'transparent'
              })}
            >
              <CapyArt id={item.id} size={40} />
            </Pressable>
          )}
        />
      )
  } else if (tab === 'Stickers') {
    const q = fold(query.trim())
    const items: any[] = q
      ? STICKERS.filter((sticker: any) => fold(sticker.label + ' ' + t(sticker.label)).includes(q))
      : (PACKS.find((item: any) => item.name === pack)?.stickers ?? [])
    body = (
      <>
        {!q ? (
          <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 12, marginBottom: 6 }}>
            {PACKS.map((item: any) => (
              <Pressable
                key={item.name}
                accessibilityRole='tab'
                accessibilityState={{ selected: pack === item.name }}
                onPress={() => setPack(item.name)}
                style={{
                  minHeight: 32,
                  paddingHorizontal: 12,
                  borderRadius: 999,
                  justifyContent: 'center',
                  backgroundColor: pack === item.name ? theme.accentSoft : theme.surface2,
                  borderWidth: 1,
                  borderColor: pack === item.name ? theme.accentBorder : theme.border
                }}
              >
                <T size={13} weight={600} color={pack === item.name ? theme.accent : theme.text2}>
                  {t(item.name)}
                </T>
              </Pressable>
            ))}
          </View>
        ) : null}
        {items.length === 0 ? (
          <T size={14} muted style={{ padding: 16 }}>
            {t('No stickers for “{query}”.', { query: query.trim() })}
          </T>
        ) : (
          <FlatList
            key='stickers'
            data={items}
            numColumns={4}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps='handled'
            contentContainerStyle={{ paddingHorizontal: 8 }}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={t('Send the {name} sticker', { name: t(item.label) })}
                onPress={() => onSticker?.({ id: item.id, label: item.label })}
                style={({ pressed }) => ({
                  width: '25%',
                  alignItems: 'center',
                  paddingVertical: 6,
                  borderRadius: 12,
                  backgroundColor: pressed ? theme.surface2 : 'transparent'
                })}
              >
                <StickerArt id={item.id} size={64} />
                <T size={11} muted numberOfLines={1}>
                  {t(item.label)}
                </T>
              </Pressable>
            )}
          />
        )}
      </>
    )
  } else {
    const q = query.trim().toLowerCase()
    const items = recentGifs().filter((gif) => !q || gif.name.toLowerCase().includes(q))
    body = (
      <FlatList
        key='gifs'
        data={items}
        numColumns={3}
        keyExtractor={(item) => item.path}
        keyboardShouldPersistTaps='handled'
        contentContainerStyle={{ paddingHorizontal: 10, gap: 6 }}
        columnWrapperStyle={{ gap: 6 }}
        ListHeaderComponent={
          <Pressable
            accessibilityRole='button'
            onPress={onPickGifs}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              minHeight: 48,
              paddingHorizontal: 14,
              marginBottom: 4,
              borderRadius: 12,
              borderWidth: 1,
              borderStyle: 'dashed',
              borderColor: theme.accentBorder
            }}
          >
            <Icon name='image' size={20} color={theme.accent} />
            <T size={15} weight={600} color={theme.accent}>
              {t('Pick GIFs from your photos')}
            </T>
          </Pressable>
        }
        ListEmptyComponent={
          <T size={13} muted style={{ padding: 12 }}>
            {t('The GIFs you send show here, to send again.')}
          </T>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={item.name}
            onPress={() => onRecentGif?.(item)}
            style={{
              flex: 1 / 3,
              aspectRatio: 1,
              borderRadius: 10,
              overflow: 'hidden',
              backgroundColor: theme.surface2
            }}
          >
            {item.preview ? (
              <Image source={{ uri: item.preview }} style={{ width: '100%', height: '100%' }} />
            ) : null}
          </Pressable>
        )}
      />
    )
  }

  return (
    <View
      accessibilityLabel={t('Emoji, GIFs and stickers')}
      style={{ height, backgroundColor: theme.panel, borderTopWidth: 1, borderColor: theme.border }}
    >
      <View
        accessibilityRole='tablist'
        style={{ flexDirection: 'row', gap: 4, padding: 8, paddingBottom: 6 }}
      >
        {tabs.map((name) => {
          const on = tab === name
          return (
            <Pressable
              key={name}
              accessibilityRole='tab'
              accessibilityState={{ selected: on }}
              onPress={() => {
                setTab(name)
                setQuery('')
              }}
              style={{
                flex: 1,
                minHeight: 34,
                borderRadius: theme.android ? 17 : 9,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? theme.surfaceSelected : 'transparent'
              }}
            >
              <T size={13} weight={600} color={on ? theme.accent : theme.text3}>
                {t(name)}
              </T>
            </Pressable>
          )
        })}
      </View>
      {search}
      <View style={{ flex: 1 }}>{body}</View>
    </View>
  )
}
