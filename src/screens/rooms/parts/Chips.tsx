// The member list's chips (the desktop's members.js and the member card's head): you, owner, admin,
// moderator, removed, blocked (a block the account held before 1.0.12: no screen blocks anyone or
// shows a safety code since), muted. Small pills in the list's colours: the owner amber, you the
// accent, removed and blocked red, the rest quiet.
import { View } from 'react-native'
import { Icon, T } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import type { Member } from '../../../store/rooms'

type Tone = 'plain' | 'owner' | 'accent' | 'ok' | 'danger'

export function SmallChip({
  label,
  tone = 'plain',
  icon
}: {
  label: string
  tone?: Tone
  icon?: string
}) {
  const theme = useTheme()
  const look = {
    plain: { bg: theme.surface2, fg: theme.text2, border: theme.border },
    owner: { bg: theme.surface2, fg: theme.warning, border: theme.border },
    accent: { bg: theme.accentSoft, fg: theme.accent, border: theme.accentBorder },
    ok: { bg: theme.successSoft, fg: theme.success, border: theme.successBorder },
    danger: { bg: theme.dangerSoft, fg: theme.danger, border: theme.dangerBorder }
  }[tone]
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        paddingHorizontal: 7,
        paddingVertical: 1,
        borderRadius: 999,
        backgroundColor: look.bg,
        borderWidth: 1,
        borderColor: look.border
      }}
    >
      {icon ? <Icon name={icon} size={11} color={look.fg} /> : null}
      <T size={11} weight={600} color={look.fg} lineHeight={15}>
        {label}
      </T>
    </View>
  )
}

// The chips of a person in a room, in the member list's order
export function memberChips(member: Member) {
  const chips: { label: string; tone: Tone; icon?: string }[] = []
  if (member.me) chips.push({ label: t('you'), tone: 'accent' })
  if (member.owner || member.role === 'owner') chips.push({ label: t('owner'), tone: 'owner' })
  if (member.role === 'admin') chips.push({ label: t('admin'), tone: 'plain' })
  if (member.role === 'moderator') chips.push({ label: t('moderator'), tone: 'plain' })
  if (member.blocked) chips.push({ label: t('blocked'), tone: 'danger' })
  else if (member.banned) chips.push({ label: t('removed'), tone: 'danger' })
  if (member.muted && !member.banned) chips.push({ label: t('muted'), tone: 'plain' })
  return chips
}

export function MemberChips({ member }: { member: Member }) {
  return (
    <>
      {memberChips(member).map((chip) => (
        <SmallChip key={chip.label} label={chip.label} tone={chip.tone} icon={chip.icon} />
      ))}
    </>
  )
}

// How they are, in one word (10.7): Online, Away, Busy or Offline; never for how long
export function presenceWord(member: Member) {
  if (!member.online) return t('Offline')
  if (member.presence === 'busy') return t('Busy')
  if (member.presence === 'away') return t('Away')
  return t('Online')
}

// The avatar's dot for a member: green, amber (away), red (busy) or grey when offline
export function presenceOf(member: Member) {
  if (!member.online) return 'offline' as const
  if (member.presence === 'away' || member.presence === 'busy') return member.presence
  return 'active' as const
}
