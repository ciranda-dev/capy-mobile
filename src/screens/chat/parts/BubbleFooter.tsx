import type { ReactNode } from 'react'
import { Text, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { t } from '../../../i18n'
import { timeOf } from '../../../store/format'
import { Icon } from '../../../ui'

const FOOTER_GAP = 4
// alpha 1/255: Android reads 'transparent' as no color, and the twin took the words' ink
const GHOST_INK = 'rgba(0, 0, 0, 0.004)'

type Props = {
  at: number
  pinned: boolean
  unverified: boolean
  edited: boolean
  status: { label: string; icon: string; seen: boolean } | null
  pending: boolean
  onMine: boolean
  onEdited: () => void
  onLongPress: () => void
}

function partsOf(props: Props, ghost: boolean, theme: ReturnType<typeof useTheme>) {
  const { pinned, unverified, edited, status, onMine } = props
  const footerInk = onMine ? theme.onAccent : theme.text3
  const paint = ghost ? GHOST_INK : footerInk
  const parts: ReactNode[] = []
  if (pinned) {
    parts.push(
      ghost ? (
        <View key='pin' style={{ width: 13, height: 1 }} />
      ) : (
        <View key='pin' accessible accessibilityLabel={t('Pinned')}>
          <Icon name='pin' size={13} color={onMine ? theme.onAccent : theme.accent} />
        </View>
      )
    )
  }
  if (unverified) {
    parts.push(
      ghost ? (
        <View key='warn' style={{ width: 12, height: 1 }} />
      ) : (
        <View key='warn' accessible accessibilityLabel={t('Unverified')}>
          <Icon name='warn' size={12} color={theme.warning} />
        </View>
      )
    )
  }
  if (edited) {
    parts.push(
      <Text
        key='edited'
        onPress={ghost ? undefined : props.onEdited}
        onLongPress={ghost ? undefined : props.onLongPress}
        suppressHighlighting
        style={{ fontFamily: fonts[500], fontSize: 11, lineHeight: 14, color: paint }}
      >
        {t('Edited')}
      </Text>
    )
  }
  parts.push(
    <Text key='time' style={{ fontFamily: fonts[500], fontSize: 11, lineHeight: 14, color: paint }}>
      {timeOf(props.at)}
    </Text>
  )
  if (status) {
    parts.push(
      ghost ? (
        <View key='tick' style={{ width: 13, height: 1 }} />
      ) : (
        <Icon
          key='tick'
          name={status.icon}
          size={13}
          color={status.seen ? (onMine ? theme.tickSeen : theme.accent) : footerInk}
        />
      )
    )
    if (props.pending) {
      parts.push(
        <Text
          key='word'
          style={{ fontFamily: fonts[500], fontSize: 11, lineHeight: 14, color: paint }}
        >
          {status.label}
        </Text>
      )
    }
  }
  return parts
}

export function Footer(props: Props) {
  const theme = useTheme()
  return (
    <View
      pointerEvents={props.edited ? 'box-none' : 'none'}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: FOOTER_GAP,
        opacity: props.onMine ? 0.82 : 1
      }}
    >
      {partsOf(props, false, theme)}
    </View>
  )
}

export function FooterGhost(props: Props) {
  const theme = useTheme()
  return (
    <Text accessibilityElementsHidden importantForAccessibility='no-hide-descendants'>
      <View style={{ width: 8, height: 1 }} />
      {partsOf(props, true, theme).map((part, i) =>
        i === 0 ? part : [<View key={'gap' + i} style={{ width: FOOTER_GAP, height: 1 }} />, part]
      )}
    </Text>
  )
}
