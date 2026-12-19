// A person's tile on the stage (mobile.css .tile, desktop call.js buildTile): their camera filling
// it, or their face with their voice's level as a ring round it; the green border while their own
// voice detector hears them; their name (yours "(you)", with the mic off when you're muted); the
// signal of this phone's link to them; a raised hand with its place in line. A tap holds the tile
// on the stage; for the room's owner or an admin a long press offers mute, lower hand, remove.
// 0.0.4 item 7: your camera on but giving no frames shows your face and says so (restarting, then
// "Camera not sending"), never a blank picture. 1.0.20: your tile also says what the background
// effect is doing (EffectPill), and once it stopped and took your camera off for the others, says
// that nothing went out without it and how to go on (the bar's Camera, which turns it on without)
import { memo, useSyncExternalStore } from 'react'
import {
  ActivityIndicator,
  Pressable,
  View,
  type LayoutChangeEvent,
  type ViewStyle
} from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Avatar, Icon, T } from '../../../ui'
import { t, lang } from '../../../i18n'
import { media } from '../media'
import { levelSignal, state as session } from '../state/session'
import { signalLabel } from '../lib/connection'
import { Signal } from './Signal'
import { stage } from './colors'
import { labelOf, type Person } from './people'
import { EffectPill } from './EffectPill'
import * as perf from '../../../lib/perf'

export type TileSize = 'grid' | 'strip' | 'pip'

// 1st, 2nd (desktop call.js ordinal): the English suffixes are English only
function ordinal(n: number) {
  if (lang === 'ar') return String(n)
  if (lang !== 'en') return n + 'º'
  const tens = n % 100
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'
  return n + suffix
}

export const Tile = memo(function Tile({
  person,
  size,
  style,
  onPress,
  onLongPress,
  onLayout,
  showName = true
}: {
  person: Person
  size: TileSize
  style?: ViewStyle
  onPress?: () => void
  onLongPress?: () => void
  onLayout?: (event: LayoutChangeEvent) => void
  showName?: boolean
}) {
  perf.count('render', 'Tile', 0)
  const theme = useTheme()
  const name = labelOf(person)
  const shown = person.me ? t('{name} (you)', { name }) : name
  // your camera on and no picture from it: the tile is a voice tile that says so
  const picture = person.me && person.video ? person.picture : undefined
  const video = person.video && !picture
  // the note under your face: the camera restarting or not sending, or the effect that stopped it
  const note: Note | undefined =
    picture ?? (person.me && !person.video && person.effectStopped ? 'effect' : undefined)
  const face = size === 'grid' ? 64 : size === 'pip' ? 34 : 34
  const said = [
    shown,
    person.speaking ? t('talking') : null,
    person.me && person.muted ? t('Muted') : null,
    picture === 'restarting'
      ? t('camera restarting')
      : picture === 'stalled'
        ? t('camera not sending, others don’t see you')
        : null,
    note === 'effect' ? t('Camera off') + '. ' + t(EFFECT_LINE) : null,
    person.place ? t('Hand raised, {place} in line', { place: ordinal(person.place) }) : null,
    signalLabel(person.quality, person.me) || null
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <Pressable
      accessibilityRole={onPress || onLongPress ? 'button' : undefined}
      accessibilityLabel={said}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      onLayout={onLayout}
      style={[
        {
          borderRadius: size === 'pip' ? 16 : 18,
          backgroundColor: video ? stage.videoA : stage.tile,
          borderWidth: 2,
          borderColor: person.speaking || size === 'pip' ? theme.connGood : stage.tileBorder,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          gap: 6
        },
        style
      ]}
    >
      {video ? (
        person.me ? (
          <media.SelfView
            style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}
            fit='cover'
          />
        ) : (
          <media.VideoView
            peer={person.key}
            track='camera'
            fit='cover'
            style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}
          />
        )
      ) : (
        <Face person={person} size={face} />
      )}
      {note && size === 'grid' ? <PictureNote picture={note} /> : null}
      {person.me && size === 'grid' ? (
        <EffectPill style={{ position: 'absolute', top: 10, start: 10, maxWidth: '78%' }} />
      ) : null}
      {note && size === 'strip' ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility='no-hide-descendants'
          style={{
            position: 'absolute',
            top: 6,
            ...(person.place ? { start: 6 } : { end: 6 }),
            width: 20,
            height: 20,
            borderRadius: 10,
            backgroundColor: stage.nameBg,
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Icon name='video-off' size={12} color={note === 'restarting' ? stage.sub : stage.warn} />
        </View>
      ) : null}
      {size === 'pip' ? (
        <>
          <T size={12} weight={600} color={stage.text} numberOfLines={1}>
            {shown}
          </T>
          {note ? (
            <T
              size={11}
              weight={600}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              color={note === 'restarting' ? stage.sub : stage.warn}
            >
              {note === 'stalled'
                ? t('Camera not sending')
                : note === 'effect'
                  ? t('Camera off')
                  : t('Restarting the camera…')}
            </T>
          ) : null}
          <Signal level={person.quality?.level} />
        </>
      ) : null}
      {size !== 'pip' && showName ? (
        <View
          style={{
            position: 'absolute',
            start: size === 'grid' ? 10 : 6,
            bottom: size === 'grid' ? 10 : 6,
            maxWidth: '78%',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingVertical: 4,
            paddingHorizontal: 10,
            borderRadius: 999,
            backgroundColor: stage.nameBg
          }}
        >
          <T
            size={size === 'grid' ? 12.5 : 11.5}
            weight={600}
            color='#ffffff'
            numberOfLines={1}
            style={{ flexShrink: 1 }}
          >
            {size === 'strip' && person.me ? t('You') : shown}
          </T>
          {person.me && person.muted ? (
            <Icon name='mic-off' size={12} color={stage.offText} />
          ) : person.speaking ? (
            <Icon name='mic' size={12} color='#ffffff' />
          ) : null}
        </View>
      ) : null}
      {size === 'grid' ? (
        <View style={{ position: 'absolute', end: 10, bottom: 10 }}>
          <Signal level={person.quality?.level} />
        </View>
      ) : null}
      {person.place ? (
        <View
          style={{
            position: 'absolute',
            end: size === 'grid' ? 10 : 6,
            top: size === 'grid' ? 10 : 6,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 2
          }}
          accessibilityElementsHidden
          importantForAccessibility='no-hide-descendants'
        >
          <T size={size === 'grid' ? 18 : 14} lineHeight={size === 'grid' ? 22 : 18}>
            ✋
          </T>
          {size === 'grid' ? (
            <T size={12} weight={700} mono color={stage.text}>
              {String(person.place)}
            </T>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  )
})

type Note = 'restarting' | 'stalled' | 'effect'
// 1.0.20 (spec §8d): fail closed is what lets it say "Nothing went out without it"
const EFFECT_LINE =
  'The background effect couldn’t keep up on this phone. Nothing went out without it. Turn the camera on to go on without it.'

// Under your face on a large tile: the camera starting again by itself, or not sending at all, or
// turned off because the background effect couldn't keep up, and what to do then (the bar's Camera
// button). No number, no picture that isn't there
function PictureNote({ picture }: { picture: Note }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
      style={{ alignItems: 'center', paddingHorizontal: 12, maxWidth: '92%', gap: 4 }}
    >
      {picture === 'restarting' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <ActivityIndicator size='small' color={stage.sub} />
          <T size={13} weight={600} color={stage.text}>
            {t('Restarting the camera…')}
          </T>
        </View>
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name='video-off' size={16} color={stage.warn} />
            <T size={13} weight={700} color={stage.text}>
              {picture === 'effect' ? t('Camera off') : t('Camera not sending')}
            </T>
          </View>
          <T
            size={12}
            color={stage.sub}
            align='center'
            numberOfLines={picture === 'effect' ? 4 : 2}
          >
            {picture === 'effect'
              ? t(
                  'The background effect couldn’t keep up on this phone. Nothing went out without it. Turn the camera on to go on without it.'
                )
              : t('Others don’t see you. Turn the camera off and on.')}
          </T>
        </>
      )}
    </View>
  )
}

// The face, and the voice's level as the ring round it (desktop: --level on the tile)
function Face({ person, size }: { person: Person; size: number }) {
  const level = useSyncExternalStore(levelSignal.subscribe, () =>
    Math.round((session.levels.get(person.me ? 'me' : person.key) || 0) * 10)
  )
  const ring = size >= 60 ? 5 + Math.min(4, level / 2) : 3 + Math.min(3, level / 3)
  return (
    <View
      style={{
        padding: ring,
        borderRadius: 999,
        backgroundColor: stage.ring
      }}
    >
      <Avatar
        name={person.name || person.tag}
        look={person.look}
        photo={person.photo}
        size={size}
      />
    </View>
  )
}
