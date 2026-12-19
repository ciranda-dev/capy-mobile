import { Image, View } from 'react-native'
import { useTheme } from '../theme/theme'
import { T } from './Text'

export type Presence = 'active' | 'away' | 'busy' | 'invisible' | 'offline' | null

type Props = {
  name?: string | null
  look?: number // 0-4, the five looks (mobile.css .av, .l1-.l4)
  photo?: string | null // a data: URL the worker checked (trust.photoUrl), else the letter
  size?: number // 24 xs, 34 sm, 44, 50 room, 64 lg, 96 xl
  // the dot (.st): green while active, amber while away, red while busy (the desktop's 10.7 dot),
  // grey offline, and (1.0.12) Invisible's hollow grey ring, only ever on your own avatar
  presence?: Presence
  ring?: boolean // .ring: talking in a call
  background?: string // the dot's border (the surface it sits on)
}

// The first letter of a name, as the desktop's ui/avatar.js takes it
export function initialOf(name?: string | null) {
  const first = Array.from(String(name || '?').trim())[0] || '?'
  return first.toUpperCase()
}

// The look of a room or a key with no profile, the desktop's lookOf (FNV-1a), so a room has the
// same colour on every device
export function lookOf(seed?: string | null) {
  let h = 2166136261
  for (const char of String(seed || '')) h = Math.imul(h ^ char.charCodeAt(0), 16777619)
  return (h >>> 0) % 5
}

// What a photo may be: a WebP data URL, as the worker checks it (anything else shows the letter)
export const isPhoto = (url: unknown): url is string =>
  typeof url === 'string' && /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(url)

export function Avatar({ name, look = 0, photo, size = 44, presence, ring, background }: Props) {
  const theme = useTheme()
  const dot = Math.max(10, Math.round(size * 0.27))
  const fill = theme.looks[((look % 5) + 5) % 5]
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: fill,
        alignItems: 'center',
        justifyContent: 'center',
        ...(ring && {
          borderWidth: 3,
          borderColor: theme.success
        })
      }}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {isPhoto(photo) ? (
        <Image
          source={{ uri: photo }}
          style={{ width: size, height: size, borderRadius: size / 2 }}
        />
      ) : (
        <T size={Math.round(size * 0.41)} weight={700} color={theme.avatarInk} lineHeight={size}>
          {initialOf(name)}
        </T>
      )}
      {presence && presence !== null ? (
        <View
          style={{
            position: 'absolute',
            bottom: -1,
            end: -1,
            width: dot,
            height: dot,
            borderRadius: dot / 2,
            borderWidth: 2.5,
            borderColor: background ?? theme.bg,
            backgroundColor:
              presence === 'active'
                ? theme.success
                : presence === 'away'
                  ? theme.warning
                  : presence === 'busy'
                    ? theme.danger
                    : presence === 'invisible'
                      ? (background ?? theme.bg)
                      : theme.text4
          }}
        >
          {presence === 'invisible' ? (
            <View
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                start: 0,
                end: 0,
                borderRadius: dot / 2,
                borderWidth: 2,
                borderColor: theme.text4
              }}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  )
}
