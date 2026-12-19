// The Approval card of a call's notes (desktop 1.0.21 approve-minutes.md §9): under the minutes'
// source title while the room's shared minutes are on screen, never under this phone's own. Who
// approved these exact words ("Approved by you and Ana", or nobody yet), who approved an earlier
// version of them, the line that says what an approval is, Approve (it opens the whole text first)
// or "You approved", and what an older app does. An approval is signed with your identity, seen by
// everyone in the room, and can't be taken back; nobody is asked twice, nudged or counted for not
// approving. The worker gives no time for an approval, so none shows. None in a secure room.
import { View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Button, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { navigate } from '../../../navigation'
import { getMe } from '../../../store/me'
import { getRoom } from '../../../store/rooms'
import * as ballots from '../../../store/ballots'
import { approvalsFor, approverOrder, blockOf } from '../../../lib/approvals'
import { list } from '../lib/next'
import { nameOf } from '../state/calls'

// "you", Ana, Bruno: the names an approval line lists, you first
export function approverNames(roomId: string, keys: string[]) {
  const me = getMe()?.key || ''
  return approverOrder(keys, me).map((key) => (key === me ? t('you') : nameOf(roomId, key)))
}

// "Approved by you and Ana", "Approved by Ana, Bruno and 3 more"
export function approvedLine(roomId: string, keys: string[]) {
  const names = approverNames(roomId, keys)
  if (names.length <= 3) return t('Approved by {names}', { names: list(names) })
  return t('Approved by {first}, {second} and {count} more', {
    first: names[0],
    second: names[1],
    count: names.length - 2
  })
}

export function ApprovalCard({
  roomId,
  callId,
  minutes
}: {
  roomId: string
  callId: string
  minutes: any // the room's shared minutes, as get-notes gave them (with their digest)
}) {
  ballots.useBallots()
  const theme = useTheme()
  const room = getRoom(roomId)
  const approval = approvalsFor(minutes, ballots.approvalsOf(roomId, callId))
  if (!approval || !room || room.secure) return null
  const me = getMe()?.key || ''
  const block = blockOf({
    approval,
    me,
    mayApprove: minutes?.mayApprove === true,
    muted: !!room.chatMuted || !!room.banned
  })
  const any = approval.by.length > 0
  return (
    <View
      accessibilityLabel={t('Approval')}
      style={{
        marginTop: 10,
        padding: 14,
        borderRadius: 16,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border,
        gap: 8
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <Icon name={any ? 'check2' : 'check'} size={18} color={any ? theme.success : theme.text3} />
        <T size={15} weight={700} style={{ flex: 1 }}>
          {any ? approvedLine(roomId, approval.by) : t('Nobody approved these minutes yet')}
        </T>
      </View>
      {approval.earlier.length > 0 ? (
        <T size={13} muted>
          {t('{names} approved an earlier version', {
            names: list(approverNames(roomId, approval.earlier))
          })}
        </T>
      ) : null}
      <T size={13} color={theme.text2}>
        {any
          ? t('Their approval is signed and covers this text as it is here.')
          : t(
              'An approval is signed with your identity and seen by everyone in the room. It says you read these minutes as they are here.'
            )}
      </T>
      {block.approved ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name='check' size={16} color={theme.success} />
          <T size={14} weight={600} color={theme.success}>
            {t('You approved')}
          </T>
        </View>
      ) : block.button ? (
        <Button
          label={t('Approve')}
          kind='primary'
          wide
          onPress={() => navigate('call.ApproveMinutes', { roomId, callId })}
        />
      ) : block.mutedLine ? (
        <T size={13} color={theme.danger}>
          {t('You can’t approve while you’re muted in this room')}
        </T>
      ) : null}
      <T size={12} color={theme.text4}>
        {t(
          'People on a Capy before 1.0.21 or a phone before 0.0.11 don’t see approvals and can’t approve.'
        )}
      </T>
    </View>
  )
}
