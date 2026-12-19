import { useEffect, useRef, useState } from 'react'
import { Platform, Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Button, ConfirmSheet, Input, Sheet, T } from '../../../ui'
import { t } from '../../../i18n'
import { TEXT, fitsLimit } from '../../../lib/limits'
import * as session from '../state/session'
import { startShare } from '../state/callMedia'
import { clock } from '../lib/clock'
import { REACTIONS } from '../lib/reactions'

export function Reactions({
  visible,
  hand,
  onClose
}: {
  visible: boolean
  hand: boolean
  onClose: () => void
}) {
  const theme = useTheme()
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View
        style={{ flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 12 }}
        accessibilityRole='menu'
      >
        {REACTIONS.map(([emoji, name]) => (
          <Pressable
            key={emoji}
            accessibilityRole='menuitem'
            accessibilityLabel={t('React with {reaction}', { reaction: name().toLowerCase() })}
            onPress={() => {
              session.react(emoji)
            }}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? theme.accentSoft : 'transparent'
            })}
          >
            <T size={28} lineHeight={34}>
              {emoji}
            </T>
          </Pressable>
        ))}
      </View>
      <Button
        icon='hand'
        kind={hand ? 'primary' : 'default'}
        label={hand ? t('Lower hand') : t('Raise hand')}
        onPress={() => {
          session.setHand(!hand)
          onClose()
        }}
        wide
      />
    </Sheet>
  )
}

export function LeaveSheet({
  visible,
  onClose,
  secure,
  role
}: {
  visible: boolean
  onClose: () => void
  secure: boolean
  role: string | null
}) {
  const theme = useTheme()
  return (
    <Sheet visible={visible} onClose={onClose}>
      <T
        size={18}
        weight={700}
        style={{ paddingHorizontal: 4, paddingBottom: 8 }}
        accessibilityRole='header'
      >
        {t('Leave the call?')}
      </T>
      <T size={13} muted style={{ marginHorizontal: 4, marginBottom: 10 }}>
        {secure
          ? t('The call goes on without you.')
          : t(
              'The call goes on without you. Its notes show up in the room when it ends: a computer in the call that has a notes model writes the minutes.'
            )}
      </T>
      <Button
        kind='hangup'
        wide
        label={t('Leave')}
        onPress={() => {
          onClose()
          session.leave()
        }}
      />
      {role ? (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={
            (secure ? t('End call and erase the room') : t('End call for everyone')) + ', ' + role
          }
          onPress={() => {
            onClose()
            session.endForEveryone()
          }}
          style={({ pressed }) => ({
            marginTop: 8,
            minHeight: 48,
            borderRadius: theme.android ? 999 : 14,
            borderWidth: 1,
            borderColor: theme.borderStrong,
            backgroundColor: pressed ? theme.rowPressed : theme.surface2,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10
          })}
        >
          <T size={16} weight={600} color={theme.danger}>
            {secure ? t('End call and erase the room') : t('End call for everyone')}
          </T>
          <T size={12} muted>
            {role}
          </T>
        </Pressable>
      ) : null}
      <Button kind='quiet' wide label={t('Stay')} onPress={onClose} style={{ marginTop: 4 }} />
    </Sheet>
  )
}

export function MarkSheet({
  kind,
  onClose,
  onMarked
}: {
  kind: 'decision' | 'task' | null
  onClose: () => void
  onMarked: (kind: 'decision' | 'task', at: number) => void
}) {
  const theme = useTheme()
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const at = useRef(0)
  useEffect(() => {
    if (kind) {
      at.current = session.callMoment()
      setText('')
      setProblem('')
    }
  }, [kind])
  const decision = kind === 'decision'
  const limit = decision ? TEXT.decision : TEXT.taskTitle
  const fits = fitsLimit(text, limit)
  const submit = () => {
    if (!kind || !fits) return
    const words = text.trim()
    const moment = at.current
    const now = kind
    session
      .mark(now, decision ? words : words || t('Task at {time}', { time: clock(moment) }), moment)
      .then(() => onMarked(now, Date.now()))
      .catch((err) => setProblem(t(String(err?.message || 'Something went wrong. Try again.'))))
    onClose()
  }
  return (
    <Sheet visible={!!kind} onClose={onClose}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'baseline',
          gap: 8,
          paddingHorizontal: 4,
          paddingBottom: 10
        }}
      >
        <T size={20} weight={700} style={{ flex: 1 }} accessibilityRole='header'>
          {decision ? t('Decision') : t('Task')}
        </T>
        <T size={13} mono muted>
          {t('at {time}', { time: clock(at.current) })}
        </T>
      </View>
      <Input
        value={text}
        onChangeText={setText}
        autoFocus
        limit={limit}
        placeholder={
          decision ? t('What was decided? (optional)') : t('What needs doing? (optional)')
        }
        accessibilityLabel={decision ? t('Decision') : t('Task')}
        onSubmitEditing={submit}
        returnKeyType='done'
      />
      <T size={13.5} color={theme.text2} style={{ marginHorizontal: 4, marginTop: 4 }}>
        {problem ||
          (decision
            ? t('Everyone in the room sees it in Decisions, with this moment of the call.')
            : t('It joins the room’s Tasks, with this moment of the call.'))}
      </T>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <Button label={t('Cancel')} kind='quiet' onPress={onClose} style={{ flex: 1 }} shrink />
        <Button
          kind='primary'
          label={decision ? t('Mark decision') : t('Mark task')}
          disabled={!fits}
          onPress={submit}
          style={{ flex: 1 }}
          shrink
        />
      </View>
    </Sheet>
  )
}

export function ShareSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <ConfirmSheet
      visible={visible}
      title={t('Share your screen?')}
      body={[
        t(
          'Everyone in the call sees your phone’s screen until you stop or leave the call. No sound is shared.'
        ),
        Platform.OS === 'ios'
          ? t('iOS asks next: tap Start Broadcast. Sharing begins after its countdown.')
          : t('Android asks you to confirm next.')
      ]}
      warning={t('Everything on your screen is shared: other apps and their notifications too.')}
      foot={t(
        'While you share, Capy’s privacy screen stays on: room names and previews are hidden in your list.'
      )}
      confirmLabel={t('Continue')}
      onConfirm={() => {
        onClose()
        setTimeout(() => startShare(), 400)
      }}
      onClose={onClose}
    />
  )
}
