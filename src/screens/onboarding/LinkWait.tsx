// M1·e–j · Waiting, Accept it on {name}, You're in, Not linked (the desktop's onboarding/link.js
// linkWait): one card for every state of the link, as the worker's link-status says it. Only Accept
// on the device that keeps the words sends anything of the account; a refusal says one true
// sentence. No digits to compare (the maintainer's call): what the person checks is the name and
// platform this phone gives, which the other one shows. The phone's own truth: Capy in the
// background is suspended, so the wait pauses then. "You're in" holds the first run open (hold.ts)
// until Open Capy, so it can say where the rooms come from, but only for a link this screen saw
// happen: opened with the identity already here (Capy started again before the account first
// opened), it holds nothing and goes to the rooms as soon as the account opens (0.0.2, item 23). Nothing moves between states (10.8):
// the title and the line under it keep their biggest size, the stage tile is one box, the rows keep
// two lines and the buttons their places.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { Button, StageTile, StatusRow, type Said, type StageKind } from '../../ui'
import { t } from '../../i18n'
import * as bus from '../../worker/bus'
import { getMe, useMe } from '../../store/me'
import { hold } from '../../navigation/hold'
import { clock } from '../../lock/time'
import { Frame, Quest } from './Frame'
import { flow } from './flow'
import * as reminders from '../../store/reminders'
import { deviceIcon, deviceLabel, linkView, type LinkView } from './linking'

type Refused = Exclude<LinkView, 'wait' | 'asked'>
type Shown = 'wait' | 'asked' | 'in' | Refused

// What each refusal says here (the desktop's refusals, M1·h–j): the title, the line under it, the
// stage's tone and glyph, its line and sub line (keys), Capy's line and the primary
const REFUSALS: Record<
  Refused,
  {
    title: string
    text: string
    kind: StageKind
    glyph: string
    line: string
    sub: string
    say: string
    primary: string
  }
> = {
  cantreach: {
    title: 'Not linked yet',
    text: 'Your other device took the link, but the two can’t reach each other.',
    kind: 'warn',
    glyph: 'alert',
    line: 'Can’t reach {name}.',
    sub: 'Keep Capy open on both devices, on a network.',
    say: 'Hmm, the two can’t reach each other. Same network, both open, then try again.',
    primary: 'Try again'
  },
  declined: {
    title: 'Not linked',
    text: 'Your other device answered.',
    kind: 'bad',
    glyph: 'x',
    line: '{name} didn’t add this device.',
    sub: 'Nothing of the account came here. If that was a slip, make a new link there.',
    say: 'Your other device said no. If that was you by mistake, make a new link there.',
    primary: 'Paste a new link'
  },
  expired: {
    title: 'Not linked',
    text: 'The link ran out before it was used.',
    kind: 'bad',
    glyph: 'clock',
    line: 'This link has expired. Make a new one on your other device.',
    sub: 'A link works for 10 minutes.',
    say: 'That link ran out. Ten minutes go by fast; make a new one on your other device.',
    primary: 'Paste a new link'
  },
  used: {
    title: 'Not linked',
    text: 'This link was already used.',
    kind: 'bad',
    glyph: 'x',
    line: 'This link was already used by another device. Make a new one.',
    sub: 'A link works once.',
    say: 'That link was already used. Make a new one on your other device.',
    primary: 'Paste a new link'
  },
  two: {
    title: 'Not linked',
    text: 'Two devices used the same link, so your other device refused both.',
    kind: 'bad',
    glyph: 'x',
    line: 'Two devices tried to use this link. Make a new one on your other device.',
    sub: 'Send the new one only to this device.',
    say: 'Two devices used the same link, so your other device refused both. A fresh one, sent only here, fixes it.',
    primary: 'Paste a new link'
  },
  cancelled: {
    title: 'Not linked',
    text: 'Your other device cancelled the link.',
    kind: 'bad',
    glyph: 'x',
    line: 'The link was cancelled on your other device.',
    sub: 'Make a new one there when you’re ready.',
    say: 'The link was cancelled on your other device. Make a new one there when you’re ready.',
    primary: 'Paste a new link'
  },
  failed: {
    title: 'Not linked',
    text: 'Something went wrong while this device was being added.',
    kind: 'bad',
    glyph: 'alert',
    line: 'Something went wrong. Try again.',
    sub: 'Nothing of the account came here. Make a new link on your other device.',
    say: 'Something went wrong on the way. A new link from your other device starts over.',
    primary: 'Paste a new link'
  }
}

const WAIT_SAY =
  'I sent your request. Your other device decides: nothing comes over until it says yes.'
const ASKED_SAY = '{name} has it. Look for “Add this device?” at the top of its rooms.'
const IN_SAY = 'You’re in! Your rooms are on their way from {name}.'
const WAIT_TEXT = 'Open Capy on your other device and keep it open.'
const ASKED_TEXT =
  'Capy there shows “Add this device?” at the top of its rooms, with this device’s name.'
const IN_TEXT = 'This device is linked to your account. Your 24 words stayed on {name}.'

export function LinkWait() {
  const navigation = useNavigation<any>()
  const { me } = useMe()
  const [status, setStatus] = useState<Record<string, any> | null>(flow.linkStatus)
  const [now, setNow] = useState(Date.now())
  const release = useRef<(() => void) | null>(null)

  // The first run stays open while this card shows: "You're in" says where the rooms come from.
  // Only for a link made while it shows: an identity that was here already holds nothing
  useEffect(() => {
    if (getMe()) return
    release.current = hold()
    return () => release.current?.()
  }, [])

  bus.useWorker('link-status', (message) => {
    if (typeof message.state !== 'string') return
    flow.linkStatus = message
    setStatus(message)
  })
  // A wait that started before this screen (Capy opened again on it): where it stands
  useEffect(() => {
    if (!flow.linkStatus) bus.send({ type: 'get-link-status' })
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const shown: Shown = me ? 'in' : (linkView(status?.state) ?? 'wait')
  const name =
    typeof status?.other?.name === 'string' && status.other.name
      ? status.other.name
      : t('your other device')
  const own = status?.device || {}
  const left = Math.max(0, (Number(status?.expires) || 0) - now)
  const vars = { name }

  const titles: Said[] = [
    'Waiting for your other device…',
    { key: 'Accept it on {name}', vars },
    me?.name ? { key: 'You’re in, {name}', vars: { name: me.name } } : 'You’re in',
    'Not linked',
    'Not linked yet'
  ]
  const texts: Said[] = [
    WAIT_TEXT,
    ASKED_TEXT,
    { key: IN_TEXT, vars },
    ...Object.values(REFUSALS).map((way) => way.text)
  ]
  const says: Said[] = [
    WAIT_SAY,
    { key: ASKED_SAY, vars },
    { key: IN_SAY, vars },
    ...Object.values(REFUSALS).map((way) => way.say)
  ]

  // A screen reader hears each new state, as the desktop moves the focus to the card's title
  const said = useRef<Shown | null>(null)
  const title: Said =
    shown === 'wait'
      ? titles[0]
      : shown === 'asked'
        ? titles[1]
        : shown === 'in'
          ? titles[2]
          : REFUSALS[shown].title
  useEffect(() => {
    if (said.current !== null && said.current !== shown) {
      AccessibilityInfo.announceForAccessibility(
        typeof title === 'string' ? t(title) : t(title.key, title.vars)
      )
    }
    said.current = shown
  })

  const back = () => {
    bus.send({ type: 'stop-linking' })
    flow.linkStatus = null
    release.current?.()
    navigation.replace('onboarding.Link')
  }
  const act = () => {
    if (shown === 'in') {
      flow.linkStatus = null
      release.current?.()
      release.current = null
      reminders.start(me?.key, null) // no words here: the path has only the lock (0.0.4, item 16)
      // (the account's profile is the words device's: a name comes with it)
      if (!me?.name) navigation.replace('onboarding.Name')
      return
    }
    if (shown === 'cantreach') {
      bus.command({ type: 'retry-link' }).catch(() => {})
      return
    }
    back()
  }

  const shield = (
    <StatusRow
      icon='shield'
      title={t('Nothing of your account travels yet.')}
      line={t('Only Accept on your other device sends it. Capy on it asks: Add this device?')}
    />
  )
  const saysItIs = (
    <StatusRow
      icon={deviceIcon(own.platform)}
      title={t('This device says it is “{device}”.', { device: deviceLabel(own) })}
      line={t('That is what your other device shows. Decline there if it isn’t yours.')}
    />
  )

  let say: Said
  let text: Said
  let stage: { kind: StageKind; glyph: string; line: string; sub?: string }
  let rows: ReactNode
  let primary: string | null = null
  if (shown === 'wait') {
    say = WAIT_SAY
    text = WAIT_TEXT
    stage = {
      kind: 'rings',
      glyph: 'devices',
      line: t('Looking for your other device'),
      sub: t('Keep this screen open: in the background the wait pauses.')
    }
    rows = (
      <>
        {shield}
        {saysItIs}
      </>
    )
  } else if (shown === 'asked') {
    say = { key: ASKED_SAY, vars }
    text = ASKED_TEXT
    stage = {
      kind: 'rings',
      glyph: deviceIcon(status?.other?.platform),
      line: name + ' · ' + t('has your request'),
      sub: left > 0 ? t('{time} left', { time: clock(left) }) : ''
    }
    rows = (
      <>
        {shield}
        {saysItIs}
      </>
    )
  } else if (shown === 'in') {
    say = { key: IN_SAY, vars }
    text = { key: IN_TEXT, vars }
    stage = {
      kind: 'ok',
      glyph: 'check',
      line: (own.name || t('This device')) + ' · ' + t('added from {name}', vars),
      sub: t('Linked device')
    }
    rows = (
      <StatusRow
        icon='devices'
        title={t('Your rooms and messages are coming over from {name}.', vars)}
        line={t('Keep both open for a while: they need to be open at the same time.')}
      />
    )
    primary = 'Open Capy'
  } else {
    const way = REFUSALS[shown]
    say = way.say
    text = way.text
    stage = { kind: way.kind, glyph: way.glyph, line: t(way.line, vars), sub: t(way.sub) }
    rows =
      shown === 'cantreach' ? <StatusRow icon='clock' title={t('Nothing came for 60 s')} /> : shield
    primary = way.primary
  }

  const waiting = shown === 'wait' || shown === 'asked'
  return (
    <Frame say={say} sayAlso={says}>
      <Quest
        eyebrow={shown === 'in' ? 'Link · Done' : 'Link · Step 2 of 2'}
        steps={3}
        done={shown === 'in' ? 3 : 2}
        title={title}
        titleAlso={titles}
        text={text}
        textAlso={texts}
        actions={
          <View style={{ gap: 2 }}>
            {/* the primary keeps its place while the request waits (10.8) */}
            <View style={{ opacity: primary ? 1 : 0 }} pointerEvents={primary ? 'auto' : 'none'}>
              <Button
                kind='primary'
                xl
                wide
                label={t(primary ?? 'Paste a new link')}
                said={primary ?? 'Paste a new link'}
                also={['Try again', 'Paste a new link', 'Open Capy']}
                onPress={act}
              />
            </View>
            <View
              style={{ opacity: shown === 'in' ? 0 : 1 }}
              pointerEvents={shown === 'in' ? 'none' : 'auto'}
            >
              <Button
                kind='quiet'
                wide
                label={waiting ? t('Cancel') : t('Back')}
                said={waiting ? 'Cancel' : 'Back'}
                also={['Cancel', 'Back']}
                onPress={back}
              />
            </View>
          </View>
        }
      >
        <View style={{ height: 10 }} />
        <StageTile kind={stage.kind} glyph={stage.glyph} line={stage.line} sub={stage.sub} />
        {rows}
      </Quest>
    </Frame>
  )
}
