import { Fragment, useState } from 'react'
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../../theme/theme'
import { Avatar, T } from '../../../ui'
import { rtl, t } from '../../../i18n'
import { authorOf, type Room } from '../../../store/rooms'
import { useDevPress } from '../../../dev/press'
import { listed } from '../../../lib/listed'

const FSI = String.fromCharCode(0x2068)
const PDI = String.fromCharCode(0x2069)

export function Typing({ text }: { text: string }) {
  const theme = useTheme()
  return (
    <View
      accessibilityLiveRegion='none'
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, marginStart: 40 }}
    >
      <View
        style={{
          flexDirection: 'row',
          gap: 3,
          paddingVertical: 8,
          paddingHorizontal: 10,
          borderRadius: 14,
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: theme.border
        }}
      >
        {[0, 1, 2].map((i) => (
          <View
            key={i}
            style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.text3 }}
          />
        ))}
      </View>
      <T size={13} color={theme.text3}>
        {text}
      </T>
    </View>
  )
}

export function DayPill({ label }: { label: string }) {
  const theme = useTheme()
  return (
    <View
      accessibilityRole='header'
      style={{
        alignSelf: 'center',
        paddingVertical: 4,
        paddingHorizontal: 12,
        borderRadius: 999,
        backgroundColor: theme.surface2,
        marginVertical: 6
      }}
    >
      <T size={12} weight={600} color={theme.text3}>
        {label}
      </T>
    </View>
  )
}

export function SysLine({ text, color }: { text: string; color?: string }) {
  const theme = useTheme()
  return (
    <T
      size={12}
      color={color ?? theme.text4}
      align='center'
      style={{ marginVertical: 2, alignSelf: 'center' }}
    >
      {text}
    </T>
  )
}

export function PeopleLine({ room, people, words }: { room: Room; people: any[]; words: string }) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const [open, setOpen] = useState(false)
  const all = open || people.length <= 3
  const others = t('{count} others', { count: people.length - 2 })
  useDevPress(others, all ? null : () => setOpen(true))
  const authors = people.map((message) => authorOf(room, message))
  const name = (author: any, i: number) => {
    const text = author.name || author.tag || t('Someone')
    const shown = rtl ? FSI + text + PDI : text
    if (people[i].mine || !room.members.has(author.key)) return shown
    return (
      <T
        key={author.key + i}
        size={12}
        weight={600}
        color={theme.text3}
        accessibilityRole='link'
        onPress={() => navigation.navigate('rooms.Member', { roomId: room.id, key: author.key })}
      >
        {shown}
      </T>
    )
  }
  const names = (all ? authors : authors.slice(0, 2)).map(name)
  if (!all) {
    names.push(
      <T
        key='others'
        size={12}
        weight={600}
        color={theme.text3}
        accessibilityRole='link'
        onPress={() => setOpen(true)}
      >
        {others}
      </T>
    )
  }
  const parts = words.split(/\{(\w+)\}/).map((part, i) => {
    if (i % 2 === 0) return part
    return part === 'names' ? listed(names) : names[0]
  })
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'center',
        gap: 6,
        maxWidth: '88%',
        marginVertical: 2
      }}
    >
      <View
        style={{ flexDirection: 'row' }}
        accessibilityElementsHidden
        importantForAccessibility='no-hide-descendants'
      >
        {authors.slice(0, 3).map((author, i) => (
          <View
            key={author.key + i}
            style={{
              marginEnd: i < Math.min(authors.length, 3) - 1 ? -4 : 0,
              zIndex: 3 - i,
              borderRadius: 12,
              borderWidth: 2,
              borderColor: theme.bg
            }}
          >
            <Avatar
              name={author.name || author.tag}
              look={author.look}
              photo={author.photo}
              size={20}
            />
          </View>
        ))}
      </View>
      <T size={12} color={theme.text4} style={{ flexShrink: 1 }}>
        {parts.map((part, i) => (
          <Fragment key={i}>{part}</Fragment>
        ))}
      </T>
    </View>
  )
}

export function Divider({ text, color }: { text: string; color?: string }) {
  const theme = useTheme()
  return (
    <View
      accessibilityRole='text'
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8 }}
    >
      <View style={{ flex: 1, height: 1, backgroundColor: color ?? theme.border }} />
      <T
        size={12}
        weight={color ? 700 : 400}
        color={color ?? theme.text4}
        style={color ? { letterSpacing: 0.6 } : undefined}
      >
        {text}
      </T>
      <View style={{ flex: 1, height: 1, backgroundColor: color ?? theme.border }} />
    </View>
  )
}
