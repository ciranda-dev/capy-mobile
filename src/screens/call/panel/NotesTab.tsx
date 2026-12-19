// The call's Notes (11.7, desktop call/shared-notes.js): one document of that meeting that everyone
// in the call edits together, line by line (spec §2: a phone keyboard edits one line at a time). A
// line someone else is typing in is locked, with "Ana is typing…"; each line shows who last edited
// it; '# ', '- ' and '[] ' at a line's start make a heading, a bullet or a checkbox; a checkbox's
// menu makes it a task of the room; @name picks a person (on a checkbox, its owner). Read-only in
// the call's notes afterwards (D2).
import { useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, TextInput, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { fonts } from '../../../theme/tokens'
import { Avatar, Button, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { liveNotes, liveSignal, type NotesDoc, type Line } from '../state/sharedNotes'
import * as model from '../lib/noteModel'
import { ActionSheet, type Action } from '../parts/ActionSheet'
import { meetingOfCall } from '../state/agenda'

export function NotesTab() {
  liveSignal.use()
  const doc = liveNotes()
  useEffect(() => {
    doc?.setWatching(true)
    return () => doc?.setWatching(false)
  }, [doc])
  if (!doc) {
    return (
      <T size={14} muted>
        {t('The call is still starting…')}
      </T>
    )
  }
  return (
    <View style={{ flex: 1 }}>
      <View style={{ marginBottom: 8 }}>
        <T size={18} weight={700} accessibilityRole='header'>
          {meetingOfCall(doc.callId)?.title || t('Notes')}
        </T>
        <T size={12} muted>
          {t('written by everyone in the call, together')}
        </T>
      </View>
      <NotesEditor doc={doc} />
    </View>
  )
}

export function NotesEditor({ doc }: { doc: NotesDoc }) {
  const theme = useTheme()
  doc.signal.use()
  const [menu, setMenu] = useState<Line | null>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const [picker, setPicker] = useState<{
    id: string
    start: number
    caret: number
    query: string
  } | null>(null)
  const inputs = useRef(new Map<string, TextInput | null>()).current
  const carets = useRef(new Map<string, number>()).current
  const lines = doc.lines()
  useEffect(() => {
    if (!focusId) return
    const input = inputs.get(focusId)
    if (input) {
      input.focus()
      setFocusId(null)
    }
  })

  if (doc.empty()) return <Start doc={doc} onStart={(id) => setFocusId(id)} />

  const people = picker ? model.peopleFor(doc.people(), picker.query).slice(0, 5) : []

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps='handled'
        contentContainerStyle={{ paddingBottom: 12 }}
        accessibilityLabel={t('Shared notes')}
      >
        {lines.map((line) => (
          <LineRow
            key={line.id}
            doc={doc}
            line={line}
            refOf={(input) => inputs.set(line.id, input)}
            onCaret={(caret) => {
              carets.set(line.id, caret)
              const found = model.mentionAt(line.shownText, caret)
              setPicker(
                found ? { id: line.id, start: found.start, caret, query: found.query } : null
              )
            }}
            onEnter={() => {
              const next = doc.enter(line.id, carets.get(line.id) ?? line.shownText.length)
              if (next) setFocusId(next)
            }}
            onBackspace={() => {
              const next = doc.backspace(line.id)
              if (next && next !== line.id) setFocusId(next)
            }}
            onMenu={() => setMenu(line)}
          />
        ))}
        {!doc.readOnly ? (
          <Pressable
            accessibilityRole='button'
            onPress={() => {
              const id = doc.add(lines[lines.length - 1] || null)
              if (id) setFocusId(id)
            }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}
          >
            <Icon name='plus' size={18} color={theme.accent} />
            <T size={14} weight={600} color={theme.accent}>
              {t('Add a line')}
            </T>
          </Pressable>
        ) : null}
      </ScrollView>
      {people.length > 0 && picker ? (
        <View
          accessibilityLabel={t('People in this room')}
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 6 }}
        >
          {people.map((person) => (
            <Pressable
              key={person.key}
              accessibilityRole='button'
              onPress={() => {
                const line = lines.find((item) => item.id === picker.id)
                if (!line) return
                const name = '@' + (person.name || person.tag) + ' '
                const text =
                  line.shownText.slice(0, picker.start) + name + line.shownText.slice(picker.caret)
                doc.mention(line.id, text, person)
                setPicker(null)
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingVertical: 4,
                paddingHorizontal: 8,
                borderRadius: 999,
                backgroundColor: theme.surface2
              }}
            >
              <Avatar
                name={person.name || person.tag}
                look={person.look ?? 0}
                photo={person.photo}
                size={20}
              />
              <T size={13}>{person.name || '#' + person.tag}</T>
            </Pressable>
          ))}
        </View>
      ) : null}
      <T size={12} muted style={{ paddingVertical: 4 }} accessibilityLiveRegion='polite'>
        {doc.status()}
      </T>
      <ActionSheet
        visible={!!menu}
        onClose={() => setMenu(null)}
        title={t('Line options')}
        actions={menu ? menuActions(doc, menu) : []}
      />
    </View>
  )
}

function menuActions(doc: NotesDoc, line: Line): Action[] {
  const actions: Action[] = []
  if (!doc.readOnly) {
    const kinds: [model.Kind, string, string][] = [
      ['heading', t('Heading'), 'doc'],
      ['text', t('Text'), 'doc'],
      ['bullet', t('Bullet'), 'more'],
      ['check', t('Checkbox'), 'check']
    ]
    for (const [kind, label, icon] of kinds) {
      actions.push({
        label,
        icon,
        checked: line.kind === kind,
        run: () => doc.setKind(line.id, kind)
      })
    }
  }
  if (line.kind === 'check' && !line.task && (line.text ?? '').trim() !== '') {
    actions.push({ label: t('Make a task'), icon: 'tasks', run: () => doc.makeTask(line.id) })
  }
  if (!doc.readOnly) {
    actions.push({
      label: t('Delete line'),
      icon: 'trash',
      danger: true,
      run: () => doc.remove(line.id)
    })
  }
  return actions
}

function LineRow({
  doc,
  line,
  refOf,
  onCaret,
  onEnter,
  onBackspace,
  onMenu
}: {
  doc: NotesDoc
  line: Line
  refOf: (input: TextInput | null) => void
  onCaret: (caret: number) => void
  onEnter: () => void
  onBackspace: () => void
  onMenu: () => void
}) {
  const theme = useTheme()
  const by = line.by ? doc.who(line.by) : null
  const typing = line.lock ? doc.who(line.lock.from) : null
  const person = typing || by
  const heading = line.kind === 'heading'
  const locked = doc.readOnly || !!line.lock
  const owner = line.kind === 'check' && line.owner ? doc.who(line.owner) : null
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
        paddingVertical: 4,
        borderStartWidth: 3,
        borderColor: by ? theme.looks[((by.look % 5) + 5) % 5] : 'transparent',
        paddingStart: 8,
        marginBottom: 2
      }}
    >
      {line.kind === 'check' ? (
        <Pressable
          accessibilityRole='checkbox'
          accessibilityState={{ checked: line.doneNow, disabled: doc.readOnly }}
          accessibilityLabel={t('Done')}
          disabled={doc.readOnly}
          onPress={() => doc.toggle(line.id)}
          hitSlop={10}
          style={{
            width: 22,
            height: 22,
            marginTop: 9,
            borderRadius: theme.ios ? 11 : 6,
            borderWidth: 2,
            borderColor: line.doneNow ? theme.accent : theme.borderMuted,
            backgroundColor: line.doneNow ? theme.accent : 'transparent',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          {line.doneNow ? <Icon name='check' size={14} color={theme.onAccent} /> : null}
        </Pressable>
      ) : line.kind === 'bullet' ? (
        <View style={{ width: 22, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.text3 }} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <TextInput
          ref={refOf}
          value={line.shownText}
          editable={!locked}
          maxLength={model.MAX_TEXT}
          multiline
          blurOnSubmit
          scrollEnabled={false}
          placeholder={heading ? t('Heading') : t('Write a note')}
          placeholderTextColor={theme.text4}
          accessibilityLabel={
            { heading: t('Heading'), text: t('Text'), bullet: t('Bullet'), check: t('Checkbox') }[
              line.kind
            ]
          }
          onFocus={() => doc.focus(line.id)}
          onBlur={() => doc.blur(line.id)}
          onChangeText={(value) => {
            if (value.includes('\n')) {
              onEnter()
              return
            }
            doc.typed(line.id, value)
          }}
          onSubmitEditing={onEnter}
          onKeyPress={({ nativeEvent }) => {
            if (nativeEvent.key === 'Backspace' && line.shownText === '') onBackspace()
          }}
          onSelectionChange={({ nativeEvent }) => onCaret(nativeEvent.selection.start)}
          style={{
            color: line.doneNow ? theme.text4 : theme.text,
            fontFamily: heading ? fonts[700] : fonts[400],
            fontSize: heading ? 17 : 15.5,
            paddingVertical: 8,
            textDecorationLine: line.doneNow ? 'line-through' : 'none',
            textAlign: 'auto'
          }}
        />
        {person ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              marginTop: -4,
              marginBottom: 2
            }}
          >
            <Avatar
              name={person.name || person.tag}
              look={person.look}
              photo={person.photo}
              size={14}
            />
            <T size={11} color={typing ? theme.accent : theme.text4}>
              {(person.me && !typing ? t('You') : person.name || '#' + person.tag) +
                (typing ? ' ' + t('is typing…') : '')}
            </T>
            {owner ? (
              <T size={11} muted>
                {' · ' + t('Owner: {name}', { name: owner.name || '#' + owner.tag })}
              </T>
            ) : null}
            {line.task ? <Icon name='tasks' size={12} color={theme.text4} /> : null}
          </View>
        ) : null}
      </View>
      {!doc.readOnly || (line.kind === 'check' && !line.task) ? (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Line options')}
          onPress={onMenu}
          hitSlop={8}
          style={{ width: 32, height: 40, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name='more' size={18} color={theme.text4} />
        </Pressable>
      ) : null}
    </View>
  )
}

// A document with nothing in it: pick where to start (the meeting's own template starts by itself)
function Start({ doc, onStart }: { doc: NotesDoc; onStart: (id: string) => void }) {
  const theme = useTheme()
  if (doc.readOnly) {
    return (
      <T size={14} muted>
        {t('Nobody took notes in this call.')}
      </T>
    )
  }
  const all = model.templates(t)
  return (
    <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 12 }}>
      <T size={16} weight={700}>
        {t('Start the notes')}
      </T>
      <T size={13} muted>
        {t('Everyone in the call edits them together. Pick a template, or start empty.')}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {model.TEMPLATE_IDS.map((id) => (
          <Pressable
            key={id}
            accessibilityRole='button'
            accessibilityLabel={all[id].label + ', ' + all[id].hint}
            onPress={() => {
              const first = doc.startFrom(id)
              if (first) onStart(first)
            }}
            style={{
              width: '48%',
              padding: 12,
              borderRadius: 14,
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: theme.border,
              gap: 2
            }}
          >
            <T size={15} weight={700}>
              {all[id].label}
            </T>
            <T size={12.5} muted>
              {all[id].hint}
            </T>
          </Pressable>
        ))}
      </View>
      <Button
        label={t('Start empty')}
        onPress={() => {
          const first = doc.startFrom('blank')
          if (first) onStart(first)
        }}
      />
    </ScrollView>
  )
}
