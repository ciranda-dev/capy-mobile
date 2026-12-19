// A link's card (13.17), as the desktop's linkpreview.js draws it: under a message, from the card its
// sender's device made ({ url, host, title, description?, siteName?, image? as an inline WebP data:
// URL }), every field text, the picture only when it is an inline image; nothing is fetched. A tap
// opens the link and Copy link copies it, never in a secure room. Also the composer's bar while a
// card is coming (`bar`). actions.css .link-card
import { useState } from 'react'
import { Image, Pressable, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { openLink } from './LinkAsk'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Icon, T } from '../../../ui'
import { hostOf, linkOf } from '../lib/links'

const INLINE_IMAGE = /^data:image\/(webp|png|jpeg|gif);base64,[A-Za-z0-9+/=]+$/
const MAX_IMAGE = 200 * 1024

const textOf = (value: unknown, max: number) =>
  typeof value === 'string' ? value.slice(0, max) : ''

export type Card = {
  url?: string
  host?: string
  title?: string
  description?: string
  siteName?: string
  image?: string | null
}

export function LinkCard({
  preview,
  mine = false,
  open = true,
  loading = false,
  bar = false,
  onLongPress
}: {
  preview: Card
  mine?: boolean
  open?: boolean
  loading?: boolean
  bar?: boolean
  onLongPress?: () => void
}) {
  const theme = useTheme()
  const [copied, setCopied] = useState(false)
  const card = preview && typeof preview === 'object' ? preview : {}
  const url = textOf(card.url, 2048)
  const host = textOf(card.host, 300) || hostOf(url)
  const siteName = textOf(card.siteName, 200)
  const description = loading ? '' : textOf(card.description, 600)
  const image =
    typeof card.image === 'string' &&
    card.image.length <= MAX_IMAGE &&
    INLINE_IMAGE.test(card.image)
      ? card.image
      : null
  const href = open ? linkOf(url) : null
  const ink = mine ? theme.onAccent : theme.text
  const thumb = bar ? 44 : 56
  const body = (
    <>
      <View
        style={{
          width: thumb,
          height: thumb,
          borderRadius: 8,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: mine ? 'rgba(255,255,255,0.16)' : theme.surface2
        }}
      >
        {image ? (
          <Image source={{ uri: image }} style={{ width: thumb, height: thumb }} />
        ) : (
          <Icon name='link' size={20} color={mine ? ink : theme.text3} />
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T size={12} color={ink} numberOfLines={1} style={{ opacity: 0.72 }}>
          {siteName && siteName !== host ? `${siteName} · ${host}` : host}
        </T>
        <T size={14} weight={loading ? 500 : 700} color={ink} numberOfLines={bar ? 1 : 2}>
          {loading ? t('Getting a preview…') : textOf(card.title, 400)}
        </T>
        {description ? (
          <T size={13} color={ink} numberOfLines={bar ? 1 : 2} style={{ opacity: 0.82 }}>
            {description}
          </T>
        ) : null}
      </View>
    </>
  )
  const style = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    padding: 8,
    paddingEnd: 10,
    borderRadius: bar ? 14 : 12,
    borderWidth: 1,
    borderColor: mine ? 'rgba(255,255,255,0.22)' : bar ? theme.borderStrong : theme.border,
    backgroundColor: mine ? 'rgba(255,255,255,0.14)' : bar ? theme.surface : theme.surface2,
    ...(bar ? { borderStartWidth: 3, borderStartColor: theme.accent } : { marginTop: 8 })
  }
  return (
    <View
      accessibilityRole={bar ? undefined : 'none'}
      accessibilityLabel={bar ? undefined : t('Link preview')}
      style={style}
    >
      {href ? (
        <Pressable
          accessibilityRole='link'
          onPress={() => openLink(href)}
          onLongPress={onLongPress}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
        >
          {body}
        </Pressable>
      ) : (
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>{body}</View>
      )}
      {open && url && !bar ? (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Copy link')}
          hitSlop={8}
          onPress={() =>
            Clipboard.setStringAsync(url).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1200)
            })
          }
          style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name={copied ? 'check' : 'copy'} size={16} color={mine ? ink : theme.text3} />
        </Pressable>
      ) : null}
    </View>
  )
}
