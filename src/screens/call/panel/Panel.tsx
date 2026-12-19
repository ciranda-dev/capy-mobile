// C5/C6: the call's side panel as a card between a shrunken stage and the call's bar, which stays
// under it (desktop call.js draw's panel and call/panel.js; 0.0.3 item 13): Agenda · Notes ·
// Transcript · Messages, and More for Polls, Insights and Captions, its slot lit while one of them
// shows (S3). The raised hands, first raised first, sit on top of whatever tab is open. A secure
// room's call keeps nothing (6.3): Insights and Messages only. Decision and Task are the bar's More,
// Raise hand its Reactions: the panel repeats none of them.
import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Avatar, Button, Icon, Segmented, T } from '../../../ui'
import { t } from '../../../i18n'
import * as session from '../state/session'
import { callPeople, handsOf, labelOf } from '../parts/people'
import { hasActivity as pollsActivity } from '../state/polls'
import { liveNotes, liveSignal } from '../state/sharedNotes'
import { AgendaTab } from './AgendaTab'
import { NotesTab } from './NotesTab'
import { TranscriptTab } from './TranscriptTab'
import { MessagesTab, messagesWaiting } from './MessagesTab'
import { PollsTab } from './PollsTab'
import { InsightsTab } from './InsightsTab'
import { CaptionsTab } from './CaptionsTab'
import * as perf from '../../../lib/perf'

const { state } = session
type PanelTab = session.PanelTab

const PRIMARY: PanelTab[] = ['agenda', 'notes', 'transcript', 'messages']
const MORE: PanelTab[] = ['polls', 'insights', 'captions']

// The icon of what a tab shows: the header's panel button wears the one of the tab it opens
// (0.0.4: it wore two figures, people, whatever it opened)
export function iconOfTab(tab: PanelTab) {
  return {
    agenda: 'list',
    notes: 'pencil',
    transcript: 'transcript',
    messages: 'message',
    polls: 'layers',
    insights: 'chart',
    captions: 'captions'
  }[tab]
}

export function labelOfTab(tab: PanelTab | 'more') {
  return {
    agenda: () => t('Agenda'),
    notes: () => t('Notes'),
    transcript: () => t('Transcript'),
    messages: () => t('Messages'),
    polls: () => t('Polls'),
    insights: () => t('Insights'),
    captions: () => t('Captions'),
    more: () => t('More')
  }[tab]()
}

// The tab the panel shows: the one picked, or Insights in a secure room, which has only it and
// Messages
export function tabShown(secure: boolean): PanelTab {
  return secure && state.panelTab !== 'insights' && state.panelTab !== 'messages'
    ? 'insights'
    : state.panelTab
}

export function Panel({ roomId, secure }: { roomId: string; secure: boolean }) {
  perf.count('render', 'Panel', 0)
  const theme = useTheme()
  liveSignal.use()
  const shown: PanelTab[] = secure ? ['insights', 'messages'] : [...PRIMARY]
  const tab: PanelTab = tabShown(secure)
  const inMore = !secure && MORE.includes(tab)
  const dots: Partial<Record<PanelTab | 'more', boolean>> = {
    notes: !!liveNotes()?.activity() && tab !== 'notes',
    messages: messagesWaiting() && tab !== 'messages',
    more: pollsActivity() && tab !== 'polls'
  }
  const hands = handsOf(callPeople(roomId))
  return (
    <View
      style={{
        flex: 1,
        marginTop: 8,
        marginHorizontal: 8,
        backgroundColor: theme.bg,
        borderRadius: theme.android ? 28 : 22,
        paddingHorizontal: 16,
        overflow: 'hidden'
      }}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Close the panel')}
        onPress={session.closePanel}
        style={{ alignSelf: 'stretch', alignItems: 'center', paddingTop: 12, paddingBottom: 12 }}
      >
        <View
          style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: theme.borderMuted }}
        />
      </Pressable>
      <View
        accessibilityRole='tablist'
        style={{
          flexDirection: 'row',
          gap: 2,
          padding: 4,
          borderRadius: 14,
          backgroundColor: theme.surface
        }}
      >
        {[...shown, ...(secure ? [] : (['more'] as const))].map((name) => {
          const on = name === 'more' ? inMore : name === tab
          return (
            <Pressable
              key={name}
              accessibilityRole='tab'
              accessibilityState={{ selected: on }}
              accessibilityLabel={
                name === 'more' && inMore
                  ? t('More tabs: {tab}', { tab: labelOfTab(tab) })
                  : labelOfTab(name)
              }
              onPress={() =>
                session.openPanel(name === 'more' ? (inMore ? tab : 'insights') : name)
              }
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: 8,
                minHeight: 40,
                borderRadius: 10,
                backgroundColor: on ? theme.surfaceSelected : 'transparent'
              }}
            >
              <T
                size={13}
                weight={600}
                color={on ? theme.text : theme.text3}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {labelOfTab(name)}
              </T>
              {dots[name] ? (
                <View
                  style={{
                    position: 'absolute',
                    top: 6,
                    end: 8,
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: theme.accent
                  }}
                />
              ) : null}
            </Pressable>
          )
        })}
      </View>
      {inMore ? (
        <Segmented
          style={{ marginHorizontal: 0, marginTop: 10 }}
          value={tab}
          onChange={(value) => session.openPanel(value as PanelTab)}
          options={MORE.map((name) => ({ value: name, label: labelOfTab(name) }))}
        />
      ) : null}
      {hands.length > 0 ? <Hands roomId={roomId} /> : null}
      <View style={{ flex: 1, minHeight: 0, marginTop: 10 }}>
        {tab === 'agenda' ? <AgendaTab roomId={roomId} /> : null}
        {tab === 'notes' ? <NotesTab /> : null}
        {tab === 'transcript' ? <TranscriptTab roomId={roomId} /> : null}
        {tab === 'messages' ? <MessagesTab roomId={roomId} /> : null}
        {tab === 'polls' ? <PollsTab roomId={roomId} /> : null}
        {tab === 'insights' ? <InsightsTab roomId={roomId} /> : null}
        {tab === 'captions' ? <CaptionsTab roomId={roomId} /> : null}
      </View>
    </View>
  )
}

// The raised hands, first raised first (desktop handsList): you lower yours; the owner or an admin
// lowers anyone's they run
function Hands({ roomId }: { roomId: string }) {
  const theme = useTheme()
  const hands = handsOf(callPeople(roomId))
  return (
    <View
      accessibilityLabel={t('Raised hands')}
      style={{
        marginTop: 10,
        padding: 10,
        borderRadius: 14,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border,
        gap: 8
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name='hand' size={16} color={theme.accent} />
        <T size={13} weight={700} style={{ flex: 1 }}>
          {t('Hands raised')}
        </T>
        <T size={12} mono muted>
          {String(hands.length)}
        </T>
      </View>
      {hands.map((person) => {
        const name = labelOf(person)
        const label = person.me ? t('{name} (you)', { name }) : name
        const may = person.me || session.runsFor(person.key, roomId)
        return (
          <View key={person.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T size={12} mono muted style={{ width: 16 }}>
              {String(person.place)}
            </T>
            <Avatar
              name={person.name || person.tag}
              look={person.look}
              photo={person.photo}
              size={24}
            />
            <T size={14} style={{ flex: 1 }} numberOfLines={1}>
              {label}
            </T>
            {may ? (
              <Button
                small
                label={t('Lower')}
                accessibilityLabel={
                  person.me ? t('Lower your hand') : t('Lower {name}’s hand', { name: label })
                }
                onPress={() =>
                  person.me ? session.setHand(false) : session.control(person.key, 'lower')
                }
              />
            ) : null}
          </View>
        )
      })}
    </View>
  )
}
