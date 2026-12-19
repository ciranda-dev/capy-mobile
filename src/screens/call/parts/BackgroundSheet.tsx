// The Background sheet (1.0.20, design-1.0.20/background-effects.md §8b), one for the lobby, the
// call's More and Settings → Audio & video (settings/Media.tsx imports it from here): built as
// ui/Menu.tsx's MenuSheet is, its title, the rows Off · Light blur · Strong blur with the check of
// the one in use and a drawn swatch (a still illustration, never the camera: a live one per row
// would run the model once more per frame), then PICTURE and a strip of the four bundled pictures,
// your own (up to 3, each with its ×) and "Add your picture…" (never in a secure room's lobby or
// call: Settings is where it's added). A pick applies at once and the sheet stays, so the self view
// above shows it; the note says what the effect can't promise. Your own pictures stay on this
// phone (media/background.ts): the tiles read them from the app's documents, nothing else does.
import { useEffect, useState } from 'react'
import { Image, Pressable, ScrollView, View } from 'react-native'
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop
} from 'react-native-svg'
import { useTheme } from '../../../theme/theme'
import { Icon, MenuCancel, MenuRow, Sheet, T } from '../../../ui'
import { t } from '../../../i18n'
import { useDevPress } from '../../../dev/press'
import * as background from '../../../media/background'
import type { BackgroundPick } from '../../../media/background'

const TILE = { width: 96, height: 60, radius: 12 }
const RING = 2 // the picked tile's accent ring, 2 from its edge (the focus ring's look)

export function BackgroundSheet({
  visible,
  onClose,
  camera = true,
  secure = false,
  inSettings = false,
  onPick
}: {
  visible: boolean
  onClose: () => void
  camera?: boolean // the lobby's or the call's camera is on, so the self view shows the pick
  secure?: boolean // a secure room's lobby or call: no "Add your picture…"
  inSettings?: boolean // Settings → Audio & video: no self view there; the foot says where it shows
  onPick?: (pick: BackgroundPick) => void // the person picked (a row, a tile, a picture added)
}) {
  const theme = useTheme()
  const pick = background.usePick()
  const own = background.useOwnPictures()
  // the modes this session's check found too slow (picking one again measures again, §10.2)
  const slow = {
    light: background.useTooSlow('light') !== null,
    strong: background.useTooSlow('strong') !== null,
    image: background.useTooSlow('image') !== null
  }
  const [problem, setProblem] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  useEffect(() => {
    if (!visible) setProblem(null)
  }, [visible])

  const choose = (next: Partial<BackgroundPick>) => {
    setProblem(null)
    background.setPick(next)
    onPick?.(background.getPick())
  }
  const add = async () => {
    if (adding) return
    setProblem(null)
    setAdding(true)
    try {
      // the photo library only (no camera); the new picture is kept and picked by background.ts
      if ((await background.addOwnPicture()) === 'added') onPick?.(background.getPick())
    } catch (err) {
      setProblem(
        err instanceof Error && err.message ? err.message : t('Couldn’t read that picture.')
      )
    } finally {
      setAdding(false)
    }
  }
  const tooSlow = t('Too slow on this phone')
  const blur = pick.mode === 'blur'

  return (
    <Sheet visible={visible} onClose={onClose} scroll>
      <T
        size={20}
        weight={700}
        lineHeight={26}
        style={{ paddingHorizontal: 4, paddingBottom: 8 }}
        accessibilityRole='header'
      >
        {t('Background')}
      </T>
      <MenuRow
        item={{ label: t('Off'), checked: pick.mode === 'off', run: () => choose({ mode: 'off' }) }}
        icon={<Swatch blur={0} />}
      />
      <MenuRow
        item={{
          label: t('Light blur'),
          hint: slow.light ? tooSlow : undefined,
          checked: blur && pick.strength === 'light',
          run: () => choose({ mode: 'blur', strength: 'light' })
        }}
        icon={<Swatch blur={1} />}
      />
      <MenuRow
        item={{
          label: t('Strong blur'),
          hint: slow.strong ? tooSlow : undefined,
          checked: blur && pick.strength === 'strong',
          run: () => choose({ mode: 'blur', strength: 'strong' })
        }}
        icon={<Swatch blur={2} />}
      />

      {/* PICTURE (.gh's look, at the rows' inset) */}
      <View style={{ paddingHorizontal: 12, marginTop: 12, marginBottom: 2, gap: 1 }}>
        <T
          size={12}
          weight={600}
          color={theme.text4}
          style={{ letterSpacing: 1.2, textTransform: 'uppercase' }}
          accessibilityRole='header'
        >
          {t('Picture')}
        </T>
        {slow.image ? (
          <T size={13} color={theme.text3}>
            {tooSlow}
          </T>
        ) : null}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6, paddingHorizontal: 8, paddingVertical: 4 }}
      >
        {background.BUNDLED.map((picture) => (
          <PictureTile
            key={picture.id}
            label={t('Picture: {name}', { name: t(picture.name) })}
            source={picture.thumbnail}
            picked={pick.mode === 'image' && pick.image === picture.id}
            onPress={() => choose({ mode: 'image', image: picture.id })}
          />
        ))}
        {own.map((picture, i) => (
          <PictureTile
            key={picture.id}
            label={t('Your picture {n}', { n: i + 1 })}
            source={{ uri: picture.uri }}
            picked={pick.mode === 'image' && pick.image === 'own:' + picture.id}
            onPress={() => choose({ mode: 'image', image: 'own:' + picture.id })}
            onRemove={() => {
              setProblem(null)
              background.removeOwnPicture(picture.id)
            }}
          />
        ))}
        {own.length < background.MAX_OWN && !secure ? (
          <AddTile busy={adding} onPress={add} />
        ) : null}
      </ScrollView>
      {problem ? (
        <T size={13} color={theme.danger} style={{ paddingHorizontal: 12, marginTop: 6 }}>
          {problem}
        </T>
      ) : null}
      {/* what it can't promise; while the camera is off, how to see the pick */}
      <T
        size={13}
        lineHeight={18}
        color={theme.text3}
        style={{ paddingHorizontal: 12, marginTop: 8 }}
      >
        {!camera && !inSettings
          ? t('Turn your camera on to see it.')
          : t('Hides your room; it can miss what you hold or what’s close to you.')}
      </T>
      {inSettings ? (
        <T
          size={13}
          lineHeight={18}
          color={theme.text3}
          style={{ paddingHorizontal: 12, marginTop: 4 }}
        >
          {t('You see it before you join, in the lobby.')}
        </T>
      ) : null}
      <MenuCancel onPress={onClose} />
    </Sheet>
  )
}

// A picture to pick, 96×60 (radius 12), the picked one ringed in the accent; never mirrored and
// never tinted by the theme (it is the thing itself). Your own carries its × at the top end
function PictureTile({
  label,
  source,
  picked,
  onPress,
  onRemove
}: {
  label: string
  source: number | { uri: string }
  picked: boolean
  onPress: () => void
  onRemove?: () => void
}) {
  const theme = useTheme()
  useDevPress(label, onPress)
  const removeLabel = t('Remove this picture')
  return (
    <View
      style={{
        padding: RING,
        borderWidth: RING,
        borderRadius: TILE.radius + RING * 2,
        borderColor: picked ? theme.accent : 'transparent'
      }}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={label}
        accessibilityState={{ selected: picked }}
        onPress={onPress}
        style={({ pressed }) => ({
          width: TILE.width,
          height: TILE.height,
          borderRadius: TILE.radius,
          borderWidth: 1,
          borderColor: theme.borderStrong,
          backgroundColor: theme.surface2,
          overflow: 'hidden',
          opacity: pressed ? 0.85 : 1
        })}
      >
        <Image
          source={source}
          resizeMode='cover'
          accessibilityIgnoresInvertColors
          style={{ width: '100%', height: '100%' }}
        />
      </Pressable>
      {onRemove ? <RemoveBadge label={removeLabel} onPress={onRemove} /> : null}
    </View>
  )
}

// × (22, at the tile's top end): removed at once, no confirm; the one in use sets Background to Off
function RemoveBadge({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme()
  useDevPress(label, onPress)
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => ({
        position: 'absolute',
        top: RING * 2 + 4,
        end: RING * 2 + 4,
        width: 22,
        height: 22,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? theme.btn2BgActive : theme.btn2Bg,
        borderWidth: 1,
        borderColor: theme.btn2Line
      })}
    >
      <Icon name='x' size={14} color={theme.text2} />
    </Pressable>
  )
}

// "Add your picture…": dashed, the plus glyph; off while the photo library is up
function AddTile({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  const theme = useTheme()
  const label = t('Add your picture…')
  useDevPress(label, busy ? null : onPress)
  return (
    <View style={{ padding: RING, borderWidth: RING, borderColor: 'transparent' }}>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={label}
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        onPress={onPress}
        style={({ pressed }) => ({
          width: TILE.width,
          height: TILE.height,
          borderRadius: TILE.radius,
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: theme.borderMuted,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? theme.rowPressed : 'transparent'
        })}
      >
        <Icon name='plus' size={20} color={busy ? theme.btn2InkOff : theme.text3} />
      </Pressable>
    </View>
  )
}

// The rows' swatch, 44×28 (the mockup's .swatch): a dim room with two windows and a person in
// front; the windows sharp (Off), soft (Light blur) or softer (Strong blur). Drawn, never the camera
const ROOM = ['#4a4462', '#2b273d']
const WINDOWS = [
  { x: 4, y: 6.5, color: '#6b6388' },
  { x: 17.5, y: 5.5, color: '#7a7299' }
]
const PERSON = '#d7c3b4'

function Swatch({ blur }: { blur: 0 | 1 | 2 }) {
  const theme = useTheme()
  // a soft window is a radial fade over a larger box: its core solid, its edge gone
  const soft = blur === 1 ? { grow: 2, core: 0.5, peak: 1 } : { grow: 4, core: 0.15, peak: 0.85 }
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
      style={{
        width: 44,
        height: 28,
        borderRadius: 6,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: theme.borderStrong
      }}
    >
      <Svg width='100%' height='100%' viewBox='0 0 42 26' preserveAspectRatio='none'>
        <Defs>
          <LinearGradient id={'room' + blur} x1='0' y1='0' x2='0' y2='1'>
            <Stop offset='0' stopColor={ROOM[0]} />
            <Stop offset='1' stopColor={ROOM[1]} />
          </LinearGradient>
          {blur
            ? WINDOWS.map((one, i) => (
                <RadialGradient key={i} id={`window${blur}-${i}`} cx='50%' cy='50%' r='50%'>
                  <Stop offset='0' stopColor={one.color} stopOpacity={soft.peak} />
                  <Stop offset={String(soft.core)} stopColor={one.color} stopOpacity={soft.peak} />
                  <Stop offset='1' stopColor={one.color} stopOpacity={0} />
                </RadialGradient>
              ))
            : null}
        </Defs>
        <Rect x='0' y='0' width='42' height='26' fill={`url(#room${blur})`} />
        {WINDOWS.map((one, i) =>
          blur ? (
            <Rect
              key={i}
              x={one.x - soft.grow}
              y={one.y - soft.grow}
              width={11 + soft.grow * 2}
              height={11 + soft.grow * 2}
              fill={`url(#window${blur}-${i})`}
            />
          ) : (
            <Rect key={i} x={one.x} y={one.y} width='11' height='11' rx='2' fill={one.color} />
          )
        )}
        <Circle cx='21' cy='13.5' r='3.6' fill={PERSON} />
        <Path d='M13.5 27a7.5 7.5 0 0 1 15 0z' fill={PERSON} />
      </Svg>
    </View>
  )
}
