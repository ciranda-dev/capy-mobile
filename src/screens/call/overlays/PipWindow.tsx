import { useEffect } from 'react'
import { Platform, View } from 'react-native'
import { Avatar, T } from '../../../ui'
import { t } from '../../../i18n'
import { useTheme } from '../../../theme/theme'
import { useRoom } from '../../../store/rooms'
import { useLock } from '../../../lock/state'
import { usePref } from '../../settings/prefs'
import * as session from '../state/session'
import { recordingIn, signal as callsSignal } from '../state/calls'
import { mediaState } from '../state/callMedia'
import { media } from '../media'
import { callPeople, labelOf, shownOf } from '../parts/people'
import { stage } from '../parts/colors'

const { state } = session
const FILL = { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 } as const

export function PipWindow() {
  const theme = useTheme()
  session.useSession()
  callsSignal.use()
  const inPip = media.usePip()
  const room = useRoom(state.roomId)
  const kept = usePref('keepCallInBackground') !== false
  const privacy = usePref('privacyScreen') === true
  const locked = useLock().method !== 'off'
  const on = !!room && !room.secure && kept && !privacy && !locked && mediaState.sharing === 'off'
  const person = on ? shownOf(callPeople(room.id), state.pinned) : undefined
  const stream = person && person.video && !person.me ? person.key + '|camera' : null
  const wide = !!stream && mediaState.videos.get(person!.key)?.wide === true
  const name = person ? labelOf(person) : ''
  // nobody is recorded without seeing it, in the small window too
  const recording = on && recordingIn(room.id) ? t('Recording') : ''
  useEffect(() => {
    media.setPip(on ? { stream, name, wide, recording } : null)
  }, [on, stream, name, wide, recording])
  useEffect(() => () => media.setPip(null), [])
  // iOS draws its own window natively; Android shows this activity, so it draws only the picture
  if (Platform.OS !== 'android' || !inPip || !person) return null
  return (
    <View
      accessibilityLabel={name}
      style={{ ...FILL, backgroundColor: stage.bg, alignItems: 'center', justifyContent: 'center' }}
    >
      {stream ? (
        <media.VideoView peer={person.key} track='camera' fit='cover' style={FILL} />
      ) : (
        <Avatar
          name={person.name || person.tag}
          look={person.look}
          photo={person.photo}
          size={64}
        />
      )}
      {recording ? (
        <View
          style={{
            position: 'absolute',
            top: 6,
            start: 6,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: 999,
            backgroundColor: 'rgba(0,0,0,0.55)'
          }}
        >
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: theme.danger }} />
          <T size={10} weight={700} color='#fff'>
            {recording}
          </T>
        </View>
      ) : null}
    </View>
  )
}
