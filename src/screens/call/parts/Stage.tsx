import { useRef, useState, type ReactNode } from 'react'
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
  type ViewInstance,
  type ViewStyle
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../../../theme/theme'
import { Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { media } from '../media'
import { splitRows } from '../lib/layout'
import { deckNow, go, comeBack, stop, presenterOf, signal as deckSignal } from '../state/deck'
import { Tile } from './Tile'
import { stage } from './colors'
import { type Person } from './people'
import { CornerButton, ZoomBox } from './ZoomBox'
import { CanvasView } from './CanvasView'
import { screenKeyOf, type Share } from '../state/shares'
import { mediaState } from '../state/callMedia'
import { InkLayer, InkTools, type Tool } from './ScreenInk'
import { useRoom } from '../../../store/rooms'
import * as perf from '../../../lib/perf'

export type Frames = Map<string, { x: number; y: number; width: number; height: number }>

type Guest =
  | { kind: 'screen'; share: Share; person: Person | null }
  | { kind: 'deck'; share: Share }
  | { kind: 'canvas'; share: Share }
  | { kind: 'person'; person: Person }
  | null

export function Stage({
  roomId,
  people,
  compact,
  pinned,
  share,
  onTile,
  onTileLong,
  onMinimize,
  frames
}: {
  roomId: string
  people: Person[]
  compact: boolean
  pinned: string | null
  share: Share | null
  onTile: (person: Person) => void
  onTileLong: (person: Person) => void
  onMinimize: () => void
  frames: Frames
}) {
  perf.count('render', 'Stage', 0)
  deckSignal.use()
  const insets = useSafeAreaInsets()
  const [full, setFull] = useState(false)
  const held =
    pinned?.startsWith('person:') || pinned?.startsWith('device:')
      ? people.find((person) => person.tile === pinned)
      : null
  const guest: Guest = share
    ? share.kind === 'screen'
      ? {
          kind: 'screen',
          share,
          person: people.find((p) => screenKeyOf(p) === share.key) ?? null
        }
      : share.kind === 'deck'
        ? { kind: 'deck', share }
        : { kind: 'canvas', share }
    : held && people.length > 1
      ? { kind: 'person', person: held }
      : null
  const origin = useRef<ViewInstance>(null)
  const keep = (key: string) => (event: any) => {
    const { x, y, width, height } = event.nativeEvent.layout
    frames.set(key, { x, y, width, height })
  }

  if (compact) {
    return (
      <View style={{ height: 120, paddingHorizontal: 10, paddingVertical: 8 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, flexGrow: 1 }}
        >
          {people.map((person) => (
            <Tile
              key={person.tile}
              person={person}
              size='strip'
              showName={false}
              style={{
                flex: people.length <= 4 ? 1 : undefined,
                width: people.length <= 4 ? undefined : 86,
                minWidth: 74
              }}
              onPress={() => onTile(person)}
              onLongPress={() => onTileLong(person)}
            />
          ))}
        </ScrollView>
      </View>
    )
  }

  if (guest) {
    const strip =
      guest.kind === 'person' ? people.filter((person) => person !== guest.person) : people
    return (
      <View style={{ flex: 1, minHeight: 0, paddingHorizontal: 10, paddingVertical: 8, gap: 8 }}>
        <View style={{ flex: 1, minHeight: 0 }}>
          {guest.kind === 'person' ? (
            <Tile
              person={guest.person}
              size='grid'
              style={{ flex: 1 }}
              onPress={() => onTile(guest.person)}
              onLongPress={() => onTileLong(guest.person)}
              onLayout={keep(guest.person.device ? guest.person.tile : guest.person.key)}
            />
          ) : (
            <SharedTile
              roomId={roomId}
              guest={guest}
              corner={
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <CornerButton
                    icon='expand'
                    label={t('Full screen')}
                    onPress={() => setFull(true)}
                  />
                  <CornerButton icon='minimize' label={t('Minimize')} onPress={onMinimize} />
                </View>
              }
            />
          )}
        </View>
        <Modal
          visible={full && guest.kind !== 'person'}
          animationType='fade'
          supportedOrientations={['portrait', 'landscape']}
          onRequestClose={() => setFull(false)}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: '#000',
              paddingTop: insets.top,
              paddingBottom: insets.bottom
            }}
          >
            {guest.kind !== 'person' ? (
              <SharedTile
                roomId={roomId}
                guest={guest}
                bare
                corner={
                  <CornerButton
                    icon='shrink'
                    label={t('Exit full screen')}
                    onPress={() => setFull(false)}
                  />
                }
              />
            ) : null}
          </View>
        </Modal>
        <View style={{ flexDirection: 'row', gap: 8, height: 96 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, flexGrow: 1 }}
          >
            {strip.map((person) => (
              <Tile
                key={person.tile}
                person={person}
                size='strip'
                style={{
                  flex: strip.length <= 4 ? 1 : undefined,
                  width: strip.length <= 4 ? undefined : 86,
                  minWidth: 74
                }}
                onPress={() => onTile(person)}
                onLongPress={() => onTileLong(person)}
              />
            ))}
          </ScrollView>
        </View>
        {guest.kind === 'deck' ? <PageBar roomId={roomId} /> : null}
      </View>
    )
  }

  const rows = splitRows(people)
  return (
    <View
      ref={origin}
      style={{ flex: 1, minHeight: 0, paddingHorizontal: 10, paddingVertical: 8, gap: 8 }}
    >
      {rows.map((row, r) => (
        <View key={r} style={{ flex: 1, flexDirection: 'row', gap: 8, minHeight: 0 }}>
          {row.map((person) => (
            <Tile
              key={person.tile}
              person={person}
              size='grid'
              style={{ flex: 1 }}
              onPress={() => onTile(person)}
              onLongPress={() => onTileLong(person)}
              onLayout={(event) => {
                const { width, height } = event.nativeEvent.layout
                const rowHeight = height
                const x = event.nativeEvent.layout.x + 10
                const y = 8 + r * (rowHeight + 8)
                frames.set(person.device ? person.tile : person.key, { x, y, width, height })
              }}
            />
          ))}
        </View>
      ))}
    </View>
  )
}

function SharedTile({
  roomId,
  guest,
  corner,
  bare
}: {
  roomId: string
  guest: Exclude<Guest, null | { kind: 'person'; person: Person }>
  corner: ReactNode
  bare?: boolean
}) {
  const frame = bare
    ? { flex: 1, backgroundColor: '#000', overflow: 'hidden' as const }
    : {
        flex: 1,
        borderRadius: 18,
        borderWidth: 2,
        borderColor: stage.tileBorder,
        backgroundColor: stage.share,
        overflow: 'hidden' as const
      }
  if (guest.kind === 'deck') return <DeckTile roomId={roomId} />
  if (guest.kind === 'canvas') {
    const people = guest.share.label.replace(/^[^·]*·\s*/, '')
    return (
      <View style={frame}>
        <CanvasView roomId={roomId} corner={corner} people={people} />
        <NamePill icon='pencil' text={guest.share.label + ' · ' + t('view only')} />
      </View>
    )
  }
  return (
    <ScreenTile key={guest.share.key} roomId={roomId} guest={guest} corner={corner} frame={frame} />
  )
}

function ScreenTile({
  roomId,
  guest,
  corner,
  frame
}: {
  roomId: string
  guest: { kind: 'screen'; share: Share; person: Person | null }
  corner: ReactNode
  frame: ViewStyle
}) {
  const [tool, setTool] = useState<Tool>(null)
  const [pinned, setPinned] = useState(false)
  // a secure room carries no ink: its workers drop every line
  const room = useRoom(roomId)
  const secure = !room || !!room.secure
  const picture = guest.person && !secure ? mediaState.videos.get(guest.person.key)?.screen : null
  const screen = guest.share.by
  return (
    <View style={frame}>
      <ZoomBox label={guest.share.label} corner={corner}>
        {(zoom) => (
          <>
            {guest.person ? (
              <media.VideoView
                peer={guest.person.key}
                track='screen'
                fit='contain'
                style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}
              />
            ) : null}
            {picture ? (
              <InkLayer
                roomId={roomId}
                screen={screen}
                picture={picture}
                scale={zoom.scale}
                tool={tool}
                pinned={pinned}
              />
            ) : null}
          </>
        )}
      </ZoomBox>
      <NamePill icon='monitor' text={guest.share.label} />
      {picture ? (
        <InkTools
          roomId={roomId}
          screen={screen}
          tool={tool}
          pinned={pinned}
          onTool={setTool}
          onPinned={setPinned}
        />
      ) : null}
    </View>
  )
}

function NamePill({ icon, text }: { icon?: string; text: string }) {
  return (
    <View
      style={{
        position: 'absolute',
        start: 10,
        bottom: 10,
        maxWidth: '85%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 4,
        paddingHorizontal: 10,
        borderRadius: 999,
        backgroundColor: 'rgba(0,0,0,0.5)'
      }}
    >
      {icon ? <Icon name={icon} size={14} color='#ffffff' /> : null}
      <T size={12.5} weight={600} color='#ffffff' numberOfLines={1}>
        {text}
      </T>
    </View>
  )
}

function DeckTile({ roomId }: { roomId: string }) {
  const theme = useTheme()
  const deck = deckNow()
  if (!deck) return null
  const mine = deck.view.mine
  const presenter = presenterOf(roomId, deck.view.by, mine)
  const following = deck.state.following
  return (
    <View
      style={{
        flex: 1,
        borderRadius: 18,
        borderWidth: 2,
        borderColor: stage.tileBorder,
        backgroundColor: stage.share,
        overflow: 'hidden',
        padding: 12
      }}
      accessibilityLabel={
        mine
          ? t('You’re presenting {name}', { name: deck.view.name })
          : t('{name} is presenting {file}', { name: presenter, file: deck.view.name })
      }
    >
      {deck.picture ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1 }}
          maximumZoomScale={4}
          minimumZoomScale={1}
          centerContent
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
        >
          <Image
            source={{ uri: deck.picture.uri }}
            resizeMode='contain'
            style={{ flex: 1, borderRadius: 10 }}
            accessibilityLabel={t('Page {page} of {pages}', {
              page: deck.state.page,
              pages: deck.state.pages
            })}
          />
        </ScrollView>
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <T size={14} color={stage.sub}>
            {t('Page {page}…', { page: deck.state.page })}
          </T>
        </View>
      )}
      <View style={{ position: 'absolute', top: 10, end: 10 }}>
        {mine ? (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Stop presenting')}
            onPress={stop}
            style={({ pressed }) => ({
              paddingVertical: 5,
              paddingHorizontal: 11,
              borderRadius: 999,
              backgroundColor: pressed ? stage.offPressed : stage.leave
            })}
          >
            <T size={13} weight={600} color='#ffffff'>
              {t('Stop presenting')}
            </T>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole='button'
            disabled={following}
            onPress={comeBack}
            style={{
              paddingVertical: 5,
              paddingHorizontal: 11,
              borderRadius: 999,
              backgroundColor: following ? 'rgba(0,0,0,0.5)' : theme.accent
            }}
          >
            <T size={13} weight={600} color={following ? '#ffffff' : theme.onAccent}>
              {following
                ? t('Following {name}', { name: presenter })
                : t('Back to {name}’s page · {page}', { name: presenter, page: deck.state.shared })}
            </T>
          </Pressable>
        )}
      </View>
      <NamePill
        icon='doc'
        text={t('{name} · page {page} of {pages}', {
          name: presenter,
          page: deck.state.page,
          pages: deck.state.pages
        })}
      />
    </View>
  )
}

function PageBar({ roomId }: { roomId: string }) {
  const deck = deckNow()
  if (!deck || !roomId) return null
  const chip = (icon: string, label: string, onPress: () => void, disabled: boolean) => (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: 44,
        height: 36,
        borderRadius: 999,
        backgroundColor: disabled ? stage.buttonOff : pressed ? stage.buttonPressed : stage.button,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 12
      })}
    >
      <Icon name={icon} size={18} color={disabled ? stage.buttonTextOff : stage.text} />
    </Pressable>
  )
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 }}>
      {chip('chev-l', t('Previous page'), () => go(-1), deck.state.page <= 1)}
      <View
        style={{
          height: 36,
          borderRadius: 999,
          backgroundColor: stage.button,
          justifyContent: 'center',
          paddingHorizontal: 14
        }}
        accessibilityLabel={t('Page {page} of {pages}', {
          page: deck.state.page,
          pages: deck.state.pages
        })}
      >
        <T size={12} mono weight={600} color={stage.text}>
          {deck.state.page + ' / ' + deck.state.pages}
        </T>
      </View>
      {chip('chev-r', t('Next page'), () => go(1), deck.state.page >= deck.state.pages)}
      {Platform.OS === 'ios' ? (
        <T size={12} color={stage.sub}>
          {t('pinch to zoom')}
        </T>
      ) : null}
    </View>
  )
}
