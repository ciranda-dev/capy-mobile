import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Button, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { agendaMinutes } from '../state'
import { MAX_AGENDA, newItem, type AgendaItem } from '../editor-state'
import { Glyph } from './Glyph'
import { FormGroup, rowStyle } from './Form'

export function Agenda({
  agenda,
  minutes,
  roomId,
  editing,
  carry,
  setCarry,
  ownerName,
  setEditingItem,
  onChange
}: {
  agenda: AgendaItem[]
  minutes: number
  roomId: string | null
  editing: boolean
  carry: { roomId: string; tasks: any[] } | null
  setCarry: (carry: null) => void
  ownerName: (key: string | null) => string
  setEditingItem: (index: number) => void
  onChange: (update: (agenda: AgendaItem[]) => AgendaItem[]) => void
}) {
  const theme = useTheme()
  const total = agendaMinutes(agenda)

  const addItem = () => {
    if (agenda.length >= MAX_AGENDA) return
    onChange((now) => [...now, newItem('', 5)])
    setEditingItem(agenda.length)
  }

  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'baseline',
          gap: 8,
          marginTop: 20,
          marginHorizontal: 20,
          marginBottom: 2
        }}
      >
        <Glyph name='agenda' size={16} color={theme.text4} />
        <T
          size={12}
          weight={600}
          color={theme.text4}
          accessibilityRole='header'
          style={{ letterSpacing: 1.2, textTransform: 'uppercase' }}
        >
          {t('Agenda')}
        </T>
        <T
          size={12}
          mono
          color={total > minutes ? theme.warning : theme.text4}
          accessibilityLabel={
            total > minutes
              ? t('The agenda runs {count} min over the meeting', {
                  count: total - minutes
                })
              : undefined
          }
        >
          {t('{total} of {length} min', { total, length: minutes })}
        </T>
      </View>
      <FormGroup>
        {agenda.map((entry, index) => (
          <Pressable
            key={entry.id}
            accessibilityRole='button'
            accessibilityLabel={[
              t('Item {number}', { number: index + 1 }),
              entry.title || t('Topic'),
              t('{count} min', { count: entry.minutes }),
              ownerName(entry.owner)
            ].join(', ')}
            onPress={() => setEditingItem(index)}
            style={({ pressed }) => [
              rowStyle(theme),
              pressed ? { backgroundColor: theme.rowPressed } : null
            ]}
          >
            <T size={12} mono muted>
              {String(index + 1)}
            </T>
            <T
              weight={600}
              numberOfLines={1}
              color={entry.title ? theme.text : theme.text4}
              style={{ flex: 1 }}
            >
              {entry.title || t('Topic')}
            </T>
            <T size={15} mono muted>
              {t('{count} min', { count: entry.minutes })}
            </T>
            <T size={15} muted numberOfLines={1} style={{ maxWidth: 110 }}>
              {ownerName(entry.owner)}
            </T>
          </Pressable>
        ))}
        {agenda.length === 0 ? (
          <View style={rowStyle(theme)}>
            <T size={14} muted style={{ flex: 1 }}>
              {t('No agenda yet. Add the topics, with their minutes and who leads each.')}
            </T>
          </View>
        ) : null}
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Add item')}
          accessibilityState={{ disabled: agenda.length >= MAX_AGENDA }}
          disabled={agenda.length >= MAX_AGENDA}
          onPress={addItem}
          style={({ pressed }) => [
            rowStyle(theme),
            pressed ? { backgroundColor: theme.rowPressed } : null
          ]}
        >
          <View style={{ width: 24, alignItems: 'center' }}>
            <Icon
              name='plus'
              size={18}
              color={agenda.length >= MAX_AGENDA ? theme.btn2InkOff : theme.accent}
            />
          </View>
          <T weight={600} color={agenda.length >= MAX_AGENDA ? theme.btn2InkOff : theme.accent}>
            {t('Add item')}
          </T>
        </Pressable>
      </FormGroup>
      {carry && carry.roomId === roomId && !editing ? (
        <View style={{ marginHorizontal: 20, marginTop: 12, gap: 8 }}>
          <T size={13} muted>
            {t('From earlier meetings in this room')}
          </T>
          <Button
            small
            kind='ghost'
            icon='plus'
            style={{ alignSelf: 'flex-start' }}
            label={
              carry.tasks.length === 1
                ? t('Add 1 open task')
                : t('Add {count} open tasks', { count: carry.tasks.length })
            }
            onPress={() => {
              onChange((now) => {
                const next = [...now]
                for (const task of carry.tasks) {
                  if (next.length >= MAX_AGENDA) break
                  const words = String(task.title || task.text || task.task || '').slice(0, 100)
                  if (!words) continue
                  const entry = newItem(t('Follow up: {task}', { task: words }), 5)
                  if (typeof task.owner === 'string' && /^[0-9a-f]{64}$/.test(task.owner)) {
                    entry.owner = task.owner
                  }
                  next.push(entry)
                }
                return next
              })
              setCarry(null)
            }}
          />
        </View>
      ) : null}
    </>
  )
}
