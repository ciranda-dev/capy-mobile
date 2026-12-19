// The room's invite as a QR code, the redesign's phone sheet (scratchpad invite-qr/spec.md "Phone
// sheet", from the desktop's trust.js showInviteQr, 9.3): the room first (its picture or letter with
// a soft ring of its colour), "Invite to {name}" and what an invite is; the code the worker encodes
// offline ('get-invite-qr' → rows of 1 and 0, the same encoder as the desktop's), drawn as one path
// on a white tile with the capybara on a 9×9-module knockout in the middle (never the room's photo:
// a scanner may read a photo as modules); the invite's two ends with Show for the whole of it in a
// popover (nothing moves, 10.8); one Copy invite that says "Copied" in place. While it's open the
// screen is at full brightness and kept awake, and a line under Copy invite says so (parts/bright.ts).
// No "Save as image": an invite is a standing capability of the room, and a file of it is one more
// copy nobody can revoke. Never a secure room's (6.3).
import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { LinearGradient } from 'expo-linear-gradient'
import * as bus from '../../worker/bus'
import { Avatar, Button, Icon, Screen, Spinner, T } from '../../ui'
import { QrCode } from '../../ui/QrCode'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { roomLook, useRoom } from '../../store/rooms'
import { copyInvite } from './actions'
import { FitText } from './parts/Fit'
import { useRoomId } from './parts/roomParam'
import { useBrightScreen } from './parts/bright'

type Qr = { invite: string; size: number; rows: string[] }

export function InviteScreen() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const room = useRoom(useRoomId())
  const [qr, setQr] = useState<Qr | null>(null)
  const [problem, setProblem] = useState('')
  const [copied, setCopied] = useState<null | boolean>(null)
  const [shown, setShown] = useState(false)
  const roomId = room?.id
  const bright = useBrightScreen(!!room && !room.secure)
  const ask = useCallback(() => {
    if (!roomId) return
    setProblem('')
    setQr(null)
    bus
      .request({ type: 'get-invite-qr', roomId }, 'invite-qr', { timeout: 20000 })
      .then((reply) =>
        setQr({
          invite: typeof reply.invite === 'string' ? reply.invite : '',
          size: Number(reply.size) || 0,
          rows: Array.isArray(reply.rows) ? reply.rows : []
        })
      )
      .catch((err) =>
        setProblem(err?.reply ? t(err.message) : t('Something went wrong. Try again.'))
      )
  }, [roomId])
  useEffect(ask, [ask])
  useEffect(() => {
    if (copied === null) return
    const timer = setTimeout(() => setCopied(null), 1600)
    return () => clearTimeout(timer)
  }, [copied])
  useEffect(() => {
    if ((!room || room.secure) && navigation.canGoBack()) navigation.goBack()
  }, [room, navigation])
  if (!room || room.secure) return <Screen>{null}</Screen>
  const close = () => navigation.canGoBack() && navigation.goBack()
  const look = theme.looks[roomLook(room) % 5]
  const codeSize = theme.android ? 300 : 292
  const copyLabel = copied === null ? t('Copy invite') : copied ? t('Copied') : t("Couldn't copy")
  return (
    <View
      style={{ flex: 1, backgroundColor: theme.bg, paddingTop: theme.android ? insets.top : 0 }}
    >
      {/* a faint wash of the accent at the top */}
      <LinearGradient
        pointerEvents='none'
        colors={[`rgba(${theme.accentRgb},0.14)`, `rgba(${theme.accentRgb},0)`]}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 380 }}
      />
      <View
        style={{ height: 52, alignItems: 'center', justifyContent: 'center', marginHorizontal: 16 }}
      >
        {theme.ios ? (
          <View
            style={{
              position: 'absolute',
              top: 4,
              width: 36,
              height: 5,
              borderRadius: 3,
              backgroundColor: theme.borderMuted
            }}
          />
        ) : (
          <T size={17} weight={700} color={theme.text2} accessibilityRole='header'>
            {t('Invite')}
          </T>
        )}
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Close')}
          onPress={close}
          hitSlop={6}
          style={{
            position: 'absolute',
            top: theme.ios ? 8 : 4,
            ...(theme.ios ? { end: 0 } : { start: -8 }),
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.ios ? theme.surface2 : 'transparent'
          }}
        >
          <Icon name='x' size={theme.ios ? 20 : 24} color={theme.text2} />
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: 'center',
          paddingHorizontal: 20,
          paddingBottom: insets.bottom + 16
        }}
      >
        {/* the room, with a soft ring of its colour */}
        <View
          style={{
            marginTop: 18,
            marginBottom: 14,
            padding: 5,
            borderRadius: 999,
            backgroundColor: withAlpha(look, 0.28)
          }}
        >
          <Avatar name={room.name} look={roomLook(room)} photo={room.photo} size={76} />
        </View>
        <T
          size={24}
          weight={800}
          align='center'
          lineHeight={28}
          accessibilityRole='header'
          style={{ letterSpacing: -0.48, marginBottom: 6 }}
        >
          {t('Invite to {name}', { name: room.name || '' })}
        </T>
        <T
          size={15}
          muted
          align='center'
          lineHeight={22}
          style={{ maxWidth: 320, marginBottom: 22 }}
        >
          {t(
            "Just an invite: whoever has it asks to join, and a member who's online lets them in."
          )}
        </T>
        <View
          style={{
            padding: 14,
            borderRadius: 24,
            backgroundColor: '#ffffff',
            borderWidth: 1,
            borderColor: theme.borderStrong,
            shadowColor: theme.isDark ? '#000000' : '#281e50',
            shadowOpacity: theme.isDark ? 0.45 : 0.25,
            shadowRadius: 20,
            shadowOffset: { width: 0, height: 12 },
            elevation: 6
          }}
        >
          <View
            style={{
              width: codeSize,
              height: codeSize,
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            {qr ? (
              <QrCode qr={qr} size={codeSize} label={t('QR code of the invite')} />
            ) : problem ? (
              <View style={{ alignItems: 'center', gap: 10, padding: 16 }}>
                <T size={14} color='#1d1a2b' align='center'>
                  {problem}
                </T>
                <Button small label={t('Try again')} onPress={ask} />
              </View>
            ) : (
              <View style={{ alignItems: 'center', gap: 8 }}>
                <Spinner size={24} />
                <T size={13} color='#57516e'>
                  {t('Drawing the code…')}
                </T>
              </View>
            )}
          </View>
        </View>
        <T size={14} color={theme.text4} align='center' style={{ marginTop: 10 }}>
          {t('Scan with another device, or copy the invite')}
        </T>
        {qr?.invite ? (
          <InviteChip invite={qr.invite} shown={shown} onToggle={() => setShown(!shown)} />
        ) : (
          <View style={{ height: 44, marginTop: 14 }} />
        )}
        <View style={{ flex: 1, minHeight: 20 }} />
        <CopyButton
          label={copyLabel}
          variants={[t('Copy invite'), t('Copied'), t("Couldn't copy")]}
          icon={copied ? 'check' : 'link'}
          disabled={!room.invite}
          onPress={async () => setCopied(await copyInvite(room))}
        />
        {/* said only while the screen really is up; its place is kept either way (10.8) */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            marginTop: 12,
            opacity: bright ? 1 : 0
          }}
          accessibilityElementsHidden={!bright}
          importantForAccessibility={bright ? 'auto' : 'no-hide-descendants'}
        >
          <Icon name='sun' size={16} color={theme.text4} />
          <T size={13} color={theme.text4} align='center'>
            {t('Brightness is up while this is open')}
          </T>
        </View>
      </ScrollView>
    </View>
  )
}

// The invite as text: its two ends in groups of four, and Show for the whole of it in a popover
// over the chip, so nothing under it moves (10.8). Always left to right, in Arabic too
function InviteChip({
  invite,
  shown,
  onToggle
}: {
  invite: string
  shown: boolean
  onToggle: () => void
}) {
  const theme = useTheme()
  const short = groups(invite.slice(0, 8)).join(' ') + ' … ' + groups(invite.slice(-8)).join(' ')
  return (
    <View style={{ marginTop: 14, alignSelf: 'center' }}>
      {shown ? (
        <View
          accessibilityRole='summary'
          accessibilityLabel={t('Invite')}
          style={{
            position: 'absolute',
            bottom: 52,
            left: 0,
            right: 0,
            zIndex: 2,
            paddingVertical: 12,
            paddingHorizontal: 14,
            borderRadius: 12,
            backgroundColor: theme.surfaceRaised,
            borderWidth: 1,
            borderColor: theme.borderStrong,
            shadowColor: '#000',
            shadowOpacity: 0.35,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: 12 },
            elevation: 8
          }}
        >
          <T
            size={12.5}
            mono
            selectable
            color={theme.text2}
            lineHeight={21}
            style={{ writingDirection: 'ltr', textAlign: 'left' }}
          >
            {groups(invite).join(' ')}
          </T>
        </View>
      ) : null}
      <View
        style={{
          height: 44,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingStart: 14,
          paddingEnd: 6,
          borderRadius: 12,
          backgroundColor: theme.surfaceRaised,
          borderWidth: 1,
          borderColor: theme.border
        }}
      >
        <T
          size={14}
          mono
          color={theme.text2}
          numberOfLines={1}
          style={{ writingDirection: 'ltr', letterSpacing: 0.28 }}
        >
          {short}
        </T>
        <Pressable
          accessibilityRole='button'
          accessibilityState={{ expanded: shown }}
          onPress={onToggle}
          hitSlop={8}
          style={({ pressed }) => ({
            height: 32,
            paddingHorizontal: 10,
            borderRadius: 8,
            justifyContent: 'center',
            backgroundColor: pressed ? theme.surface2 : 'transparent'
          })}
        >
          <FitText
            variants={[t('Show'), t('Hide')]}
            shown={shown ? t('Hide') : t('Show')}
            size={13}
            color={theme.isDark ? theme.accentHover : theme.accent}
          />
        </Pressable>
      </View>
    </View>
  )
}

// Copy invite, the one primary: full width, 52 high, the accent lit from the top with a soft glow
// (the redesign's .btn--primary); its label keeps the width of the longest it can say (10.8)
function CopyButton({
  label,
  variants,
  icon,
  disabled,
  onPress
}: {
  label: string
  variants: string[]
  icon: string
  disabled?: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  const radius = theme.android ? 999 : 16
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      accessibilityLiveRegion='polite'
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        alignSelf: 'stretch',
        borderRadius: radius,
        shadowColor: theme.accent,
        shadowOpacity: disabled ? 0 : 0.6,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 8 },
        elevation: disabled ? 0 : 4
      }}
    >
      {({ pressed }) => (
        <LinearGradient
          // the controls' standard: pressed is the primary's pressed fill, off its off fill, never a fade
          colors={
            disabled
              ? [theme.btnPrimaryBgOff, theme.btnPrimaryBgOff]
              : pressed
                ? [theme.btnPrimaryBgActive, theme.btnPrimaryBgActive]
                : [lighten(theme.accent, 0.14), theme.accent]
          }
          style={{
            minHeight: 52,
            borderRadius: radius,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            borderTopWidth: 1,
            borderColor: 'rgba(255,255,255,0.22)'
          }}
        >
          <Icon name={icon} size={20} color={disabled ? theme.btnPrimaryInkOff : theme.onAccent} />
          <FitText
            variants={variants}
            shown={label}
            size={17}
            color={disabled ? theme.btnPrimaryInkOff : theme.onAccent}
          />
        </LinearGradient>
      )}
    </Pressable>
  )
}

function groups(text: string) {
  return text.match(/.{1,4}/g) || []
}

// A #rrggbb colour at an alpha, for the avatar's ring
function withAlpha(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}

// A #rrggbb colour mixed with white (the redesign's color-mix(accent 86%, white))
function lighten(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16)
  const mix = (c: number) => Math.round(c + (255 - c) * amount)
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`
}
