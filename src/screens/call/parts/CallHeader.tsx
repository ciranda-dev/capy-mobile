import { memo, useSyncExternalStore } from 'react'
import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Icon, T } from '../../../ui'
import { t, rtl } from '../../../i18n'
import { fonts } from '../../../theme/tokens'
import * as session from '../state/session'
import { clock } from '../lib/clock'
import { hasActivity } from '../state/polls'
import * as questions from '../state/questions'
import { messagesWaiting } from '../panel/MessagesTab'
import { iconOfTab, labelOfTab } from '../panel/Panel'
import * as perf from '../../../lib/perf'
import { stage } from './colors'
import { Fit } from './Fit'

export const Header = memo(function Header({
  roomName,
  video,
  audioOnly,
  count,
  line,
  panelOpen,
  tab,
  onPanel,
  onMinimize
}: {
  roomName: string
  video: boolean
  audioOnly: boolean
  count: number
  line: string
  panelOpen: boolean
  tab: session.PanelTab
  onPanel: () => void
  onMinimize: () => void
}) {
  perf.count('render', 'Header', 0)
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingTop: 4,
        paddingBottom: 8,
        paddingHorizontal: 16
      }}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Back to the room')}
        onPress={onMinimize}
        hitSlop={10}
        style={{
          width: 28,
          height: 40,
          alignItems: 'center',
          justifyContent: 'center',
          marginStart: -6
        }}
      >
        <Icon name='chev-d' color={stage.text} />
      </Pressable>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 5,
          paddingHorizontal: 11,
          borderRadius: 999,
          backgroundColor: theme.successSoft,
          borderWidth: 1,
          borderColor: theme.successBorder
        }}
      >
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.success }} />
        <Fit
          shown={audioOnly ? t('Audio only') : video ? t('Video call') : t('Voice call')}
          variants={[t('Video call'), t('Voice call'), t('Audio only')]}
          size={13}
          weight={600}
          color={theme.success}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={17} weight={700} color={stage.text} numberOfLines={1} accessibilityRole='header'>
          {roomName}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <CallClock />
          <T size={12.5} color={stage.sub} numberOfLines={1} style={{ flex: 1 }}>
            {' · ' + t('{count} in call', { count }) + ' · ' + line}
          </T>
        </View>
      </View>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={
          panelOpen
            ? t('Close the panel: {tab}', { tab: labelOfTab(tab) })
            : t('Open the panel: {tab}', { tab: labelOfTab(tab) })
        }
        accessibilityState={{ expanded: panelOpen }}
        onPress={onPanel}
        style={{
          width: 40,
          height: 40,
          borderRadius: theme.android ? 20 : 12,
          backgroundColor: panelOpen ? theme.surfaceSelected : stage.button,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <View
          style={
            rtl && (tab === 'agenda' || tab === 'messages' || tab === 'transcript')
              ? { transform: [{ scaleX: -1 }] }
              : undefined
          }
        >
          <Icon name={iconOfTab(tab)} size={22} color={panelOpen ? theme.accent : stage.text} />
        </View>
        <PanelDot />
      </Pressable>
    </View>
  )
})

export function CallClock({ size = 12.5, color = stage.sub }: { size?: number; color?: string }) {
  useSyncExternalStore(session.tickSignal.subscribe, session.tickSignal.revision)
  const text = clock(Date.now() - session.callStart())
  return (
    <T size={size} mono color={color} style={{ fontFamily: fonts.mono500 }}>
      {text}
    </T>
  )
}

function PanelDot() {
  const theme = useTheme()
  questions.signal.use()
  if (!messagesWaiting() && !hasActivity() && !questions.hasActivity()) return null
  return (
    <View
      style={{
        position: 'absolute',
        top: 7,
        end: 7,
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: theme.accent
      }}
    />
  )
}
