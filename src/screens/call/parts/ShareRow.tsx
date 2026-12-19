import { Pressable, ScrollView, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Avatar, T, Icon } from '../../../ui'
import { useDevPress } from '../../../dev/press'
import { who } from '../state/calls'
import { ordinal, isNew, type Share } from '../state/shares'
import { stage } from './colors'

export function ShareRow({
  roomId,
  shares,
  lit,
  place,
  sharing,
  onPick,
  onLower,
  onStopShare
}: {
  roomId: string
  shares: Share[]
  lit: string | null
  place: number | null
  sharing: boolean
  onPick: (key: string) => void
  onLower: () => void
  onStopShare: () => void
}) {
  return (
    <View style={{ height: 40, justifyContent: 'center' }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingHorizontal: 12, alignItems: 'center' }}
        accessibilityRole='list'
      >
        {sharing ? <MyShareChip onStop={onStopShare} /> : null}
        {place !== null ? <HandChip place={place} onLower={onLower} /> : null}
        {shares.map((share) => (
          <ShareChip
            key={share.key}
            roomId={roomId}
            share={share}
            on={share.key === lit}
            fresh={share.key !== lit && isNew(share)}
            onPress={() => onPick(share.key)}
          />
        ))}
      </ScrollView>
    </View>
  )
}

function ShareChip({
  roomId,
  share,
  on,
  fresh,
  onPress
}: {
  roomId: string
  share: Share
  on: boolean
  fresh: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  const person = who(roomId, share.by)
  useDevPress(share.label, onPress)
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={on ? share.label + ', ' + t('on your stage') : share.label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      hitSlop={7}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 30,
        paddingStart: 4,
        paddingEnd: 10,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: on ? theme.accentBorder : stage.tileBorder,
        backgroundColor: on ? theme.accentSoft : pressed ? stage.buttonPressed : stage.button
      })}
    >
      <Avatar name={person.name || ''} look={person.look} photo={person.photo} size={22} />
      <T size={12.5} weight={600} color={on ? theme.accent : stage.text} numberOfLines={1}>
        {share.label}
      </T>
      {fresh ? (
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: theme.accent }} />
      ) : null}
    </Pressable>
  )
}

function HandChip({ place, onLower }: { place: number; onLower: () => void }) {
  const theme = useTheme()
  const words = t('Your hand is up · {place} in line', { place: ordinal(place) })
  useDevPress(t('Lower'), onLower)
  return (
    <View
      accessible
      accessibilityRole='summary'
      accessibilityLabel={words}
      accessibilityActions={[{ name: 'activate', label: t('Lower hand') }]}
      onAccessibilityAction={onLower}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 30,
        paddingStart: 10,
        paddingEnd: 4,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: theme.warning,
        backgroundColor: theme.warningSoft
      }}
    >
      <Icon name='hand' size={14} color={theme.warning} />
      <T size={12.5} weight={600} color={theme.warning} numberOfLines={1}>
        {t('Your hand is up') + ' · '}
      </T>
      <T size={12.5} weight={700} mono color={theme.warning} numberOfLines={1}>
        {t('{place} in line', { place: ordinal(place) })}
      </T>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Lower hand')}
        onPress={onLower}
        hitSlop={11}
        style={({ pressed }) => ({
          height: 22,
          paddingHorizontal: 8,
          borderRadius: 999,
          justifyContent: 'center',
          backgroundColor: pressed ? theme.warning : 'rgba(242,196,122,0.18)'
        })}
      >
        {({ pressed }) => (
          <T size={11.5} weight={700} color={pressed ? theme.warningSoft : theme.warning}>
            {t('Lower')}
          </T>
        )}
      </Pressable>
    </View>
  )
}

function MyShareChip({ onStop }: { onStop: () => void }) {
  const theme = useTheme()
  const words = t('You’re sharing your screen')
  useDevPress(t('Stop sharing your screen'), onStop)
  return (
    <View
      accessible
      accessibilityRole='summary'
      accessibilityLabel={words}
      accessibilityLiveRegion='polite'
      accessibilityActions={[{ name: 'activate', label: t('Stop sharing your screen') }]}
      onAccessibilityAction={onStop}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 30,
        paddingStart: 10,
        paddingEnd: 4,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: theme.warning,
        backgroundColor: theme.warningSoft
      }}
    >
      <Icon name='monitor' size={14} color={theme.warning} />
      <T size={12.5} weight={600} color={theme.warning} numberOfLines={1}>
        {words}
      </T>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Stop sharing your screen')}
        onPress={onStop}
        hitSlop={11}
        style={({ pressed }) => ({
          height: 22,
          paddingHorizontal: 8,
          borderRadius: 999,
          justifyContent: 'center',
          backgroundColor: pressed ? theme.warning : 'rgba(242,196,122,0.18)'
        })}
      >
        {({ pressed }) => (
          <T size={11.5} weight={700} color={pressed ? theme.warningSoft : theme.warning}>
            {t('Stop')}
          </T>
        )}
      </Pressable>
    </View>
  )
}
