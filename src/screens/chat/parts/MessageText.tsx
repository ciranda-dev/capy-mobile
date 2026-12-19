// A message's text, as the desktop's mentions.js messageText draws it: its mentions lit (yours more
// so), its links blue and opening in the browser (never in a secure room), its `:capy-…:` names
// drawn at an emoji's size (a message of Capy names alone shows them big), and its code (15.5) as
// codeblock.js draws it: inline code in JetBrains Mono on a tint, blocks on lines of their own that
// never wrap (a long line scrolls sideways) with the language and a Copy button (none in a secure
// room). Text always goes in as text.
import { Fragment, useState, type ReactNode } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { openLink } from './LinkAsk'
import { useTheme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { t } from '../../../i18n'
import { getMe } from '../../../store/me'
import { Icon } from '../../../ui'
import { codeParts, inCode, type CodePart } from '../lib/code'
import { linksIn } from '../lib/links'
import { capyOf, capyTokens, onlyCapy } from '../data/capy'
import { CapyArt } from './Art'
import { useChatColors } from './colors'

type Mark = { start: number; end: number; link?: string; key?: string }

// The mentions of a message that are really '@…' in its text, in order and apart
function mentionsOf(message: any, text: string): Mark[] {
  if (!Array.isArray(message.mentions)) return []
  const list: Mark[] = []
  let after = 0
  for (const mention of message.mentions) {
    const { key, start, end } = mention || {}
    if (typeof key !== 'string' || !Number.isInteger(start) || !Number.isInteger(end)) continue
    if (start < after || end <= start + 1 || end > text.length || text[start] !== '@') continue
    list.push({ key, start, end })
    after = end
  }
  return list
}

type Props = {
  message: any
  mine?: boolean
  links?: boolean // open links (never in a secure room)
  copy?: boolean // a code block's Copy (never in a secure room)
  size?: number
  color?: string
  onLongPress?: () => void
  // what runs on after the last word, in the text's own flow (the bubble's footer: its room is
  // reserved here, on the last line when it fits, else on a line of its own); only when the text
  // ends in words (endsInWords), never after a code block
  trailer?: ReactNode
}

// Whether a message's text ends in words a trailer can follow (not in a code block)
export function endsInWords(text: unknown) {
  const parts = codeParts(text)
  return parts.length > 0 && parts[parts.length - 1].type !== 'block'
}

// Whether a text reads right to left, from its first strong letter (the desktop's dir="auto" on a
// message): Arabic, Hebrew, Syriac, Thaana and their presentation forms are right to left; a
// letter of any other script first, or no letter at all, reads left to right
const STRONG = /[A-Za-zÀ-ɏͰ-ϿЀ-ԯ֐-ࣿיִ-﷿ﹰ-﻿]/
export function textIsRtl(text: unknown) {
  const first = STRONG.exec(typeof text === 'string' ? text : '')
  if (!first) return false
  const code = first[0].charCodeAt(0)
  return (code >= 0x0590 && code <= 0x08ff) || (code >= 0xfb1d && code <= 0xfdff) || code >= 0xfe70
}

export function MessageText({
  message,
  mine = false,
  links = true,
  copy = true,
  size = 16,
  color,
  onLongPress,
  trailer
}: Props) {
  const theme = useTheme()
  const colors = useChatColors()
  const text: string = typeof message.text === 'string' ? message.text : ''
  const parts = codeParts(text)
  const code = parts
    .filter((part) => part.type !== 'text')
    .map((p) => [p.start, p.end] as [number, number])
  const jumbo = code.length === 0 && onlyCapy(text)
  const ink = color ?? (mine ? theme.onAccent : theme.text)
  const me = getMe()?.key
  const found = links ? linksIn(text).filter((link) => !inCode(code, link.start, link.end)) : []
  const marks: Mark[] = [
    ...found.map((link) => ({ start: link.start, end: link.end, link: link.href })),
    ...mentionsOf(message, text).filter(
      (mention) =>
        !inCode(code, mention.start, mention.end) &&
        !found.some((link) => mention.start < link.end && link.start < mention.end)
    )
  ].sort((a, b) => a.start - b.start)

  const fontSize = jumbo ? 44 : size
  const lineHeight = Math.round(fontSize * (jumbo ? 1.15 : 1.35))
  // the text's own direction, whatever the window's (dir="auto"): an Arabic message reads right
  // to left in an English window, a Latin one left to right in an Arabic window
  const rtl = textIsRtl(text)
  const base = {
    fontFamily: fonts[400],
    fontSize,
    lineHeight,
    color: ink,
    textAlign: rtl ? ('right' as const) : ('left' as const),
    writingDirection: rtl ? ('rtl' as const) : ('ltr' as const)
  }

  // Runs of text, each known capy name drawn
  const runOf = (slice: string, key: string): ReactNode[] => {
    const out: ReactNode[] = []
    let at = 0
    for (const token of capyTokens(slice)) {
      if (token.at > at) out.push(slice.slice(at, token.at))
      const item = capyOf(token.id)
      if (!item) out.push(token.token)
      else {
        const art = Math.round(fontSize * (jumbo ? 1 : 1.25))
        out.push(
          <View
            key={key + '-c' + token.at}
            accessible
            accessibilityLabel={item.name}
            style={{ width: art, height: art, transform: [{ translateY: jumbo ? 0 : 3 }] }}
          >
            <CapyArt id={token.id} size={art} />
          </View>
        )
      }
      at = token.at + token.token.length
    }
    if (at < slice.length) out.push(slice.slice(at))
    return out
  }

  const segments: ReactNode[] = []
  let line: ReactNode[] = []
  const flush = (key: string) => {
    if (line.length === 0) return
    segments.push(
      <Text key={key} style={base} onLongPress={onLongPress} suppressHighlighting>
        {line}
      </Text>
    )
    line = []
  }

  parts.forEach((part, i) => {
    if (part.type === 'block') {
      flush('t' + i)
      segments.push(<CodeBlock key={'b' + i} part={part} mine={mine} copy={copy} />)
      return
    }
    if (part.type === 'code') {
      line.push(
        <Text
          key={'c' + i}
          style={{
            fontFamily: fonts.mono500,
            fontSize: Math.round(fontSize * 0.86),
            color: mine ? colors.codeMineInk : colors.codeInk,
            backgroundColor: mine ? colors.codeMineBg : colors.codeBg
          }}
        >
          {' ' + part.text + ' '}
        </Text>
      )
      return
    }
    // The line break next to a block is the block's own line
    let from = part.start
    let to = part.end
    if (parts[i - 1]?.type === 'block' && text[from] === '\n') from++
    if (parts[i + 1]?.type === 'block' && to > from && text[to - 1] === '\n') to--
    let at = from
    for (const mark of marks) {
      if (mark.start < at || mark.end > to) continue
      if (mark.start > at) line.push(...runOf(text.slice(at, mark.start), 'r' + i + '-' + at))
      const words = text.slice(mark.start, mark.end)
      if (mark.link) {
        const href = mark.link
        line.push(
          <Text
            key={'l' + mark.start}
            accessibilityRole='link'
            style={{
              color: mine ? colors.linkOnAccent : colors.link,
              textDecorationLine: mine ? 'underline' : 'none'
            }}
            onPress={() => openLink(href)}
            onLongPress={onLongPress}
          >
            {words}
          </Text>
        )
      } else {
        const isMe = mark.key === me
        line.push(
          <Text
            key={'m' + mark.start}
            style={{
              fontFamily: fonts[700],
              color: mine ? theme.onAccent : isMe ? theme.onAccent : theme.accent,
              backgroundColor: mine
                ? colors.mineShade
                : isMe
                  ? theme.accent
                  : `rgba(${theme.accentRgb},0.14)`
            }}
          >
            {words}
          </Text>
        )
      }
      at = mark.end
    }
    if (at < to) line.push(...runOf(text.slice(at, to), 'r' + i + '-' + at))
  })
  if (trailer && line.length > 0) line.push(<Fragment key='trailer'>{trailer}</Fragment>)
  flush('end')

  if (segments.length === 1) return <>{segments}</>
  return (
    <View style={{ gap: 2 }}>
      {segments.map((s, i) => (
        <Fragment key={i}>{s}</Fragment>
      ))}
    </View>
  )
}

// A code block: its language and Copy on a quiet line above it, the code in JetBrains Mono, every
// space kept, never wrapped (it scrolls sideways), left to right in Arabic too
function CodeBlock({ part, mine, copy }: { part: CodePart; mine: boolean; copy: boolean }) {
  const colors = useChatColors()
  const [copied, setCopied] = useState(false)
  const ink = mine ? colors.codeMineInk : colors.codeInk
  const border = mine ? colors.codeMineBorder : colors.codeBorder
  const label = mine ? ink : colors.codeLabel
  return (
    <View
      accessible={false}
      accessibilityLabel={part.lang || t('Code')}
      style={{
        marginVertical: 6,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: border,
        backgroundColor: mine ? colors.codeMineBg : colors.codeBg,
        overflow: 'hidden',
        direction: 'ltr'
      }}
    >
      {part.lang || copy ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: 30,
            paddingLeft: 12,
            paddingRight: 3,
            gap: 8,
            borderBottomWidth: 1,
            borderColor: border
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              fontFamily: fonts.mono500,
              fontSize: 11,
              color: label,
              opacity: mine ? 0.72 : 1
            }}
          >
            {part.lang || ''}
          </Text>
          {copy ? (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={t('Copy code')}
              hitSlop={10}
              onPress={() => {
                Clipboard.setStringAsync(part.text).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1200)
                })
              }}
              style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name={copied ? 'check' : 'copy'} size={14} color={label} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <ScrollView nestedScrollEnabled style={{ maxHeight: 360 }}>
        <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false}>
          <Text
            style={{
              fontFamily: fonts.mono500,
              fontSize: 13,
              lineHeight: 19.5,
              color: ink,
              paddingVertical: 10,
              paddingHorizontal: 12
            }}
          >
            {part.text}
          </Text>
        </ScrollView>
      </ScrollView>
    </View>
  )
}
