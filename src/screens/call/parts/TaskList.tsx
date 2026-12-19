import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Icon, T } from '../../../ui'
import { t, lang } from '../../../i18n'
import * as bus from '../../../worker/bus'
import { useRoom } from '../../../store/rooms'
import { clock } from '../lib/clock'
import { textOf } from '../lib/safe'

export function TaskList({ roomId, tasks }: { roomId: string; tasks: any[] }) {
  const theme = useTheme()
  const room = useRoom(roomId)
  if (tasks.length === 0) {
    return (
      <T size={14} muted>
        {t('None')}
      </T>
    )
  }
  return (
    <View>
      {tasks.map((task, i) => {
        const owner = task.owner ? room?.members.get(task.owner) : null
        const ownerName = task.owner
          ? owner?.me
            ? t('You')
            : owner
              ? owner.name || '#' + owner.tag
              : textOf(task.owner, 80)
          : ''
        const overdue = !task.done && task.dueAt > 0 && task.dueAt < Date.now()
        const due = task.dueAt
          ? new Date(task.dueAt).toLocaleDateString(lang, {
              weekday: 'short',
              month: 'short',
              day: 'numeric'
            })
          : textOf(task.due, 40)
        const sub = [
          ownerName,
          due ? (overdue ? t('{day} · overdue', { day: due }) : due) : '',
          task.momentMs ? t('from {time}', { time: clock(task.momentMs) }) : ''
        ]
          .filter(Boolean)
          .join(' · ')
        return (
          <View
            key={task.id}
            style={{
              flexDirection: 'row',
              gap: 10,
              alignItems: 'flex-start',
              paddingVertical: 10,
              borderBottomWidth: i < tasks.length - 1 ? 1 : 0,
              borderColor: theme.border
            }}
          >
            <Pressable
              accessibilityRole='checkbox'
              accessibilityState={{ checked: !!task.done }}
              accessibilityLabel={
                task.done
                  ? t('Mark as not done: {task}', { task: task.title })
                  : t('Mark as done: {task}', { task: task.title })
              }
              onPress={() =>
                bus.send({ type: 'set-task', roomId, task: { id: task.id, done: !task.done } })
              }
              hitSlop={10}
              style={{
                width: 24,
                height: 24,
                borderRadius: theme.ios ? 12 : 7,
                borderWidth: 2,
                borderColor: task.done ? theme.accent : theme.borderMuted,
                backgroundColor: task.done ? theme.accent : 'transparent',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {task.done ? <Icon name='check' size={14} color={theme.onAccent} /> : null}
            </Pressable>
            <View style={{ flex: 1 }}>
              <T
                size={15}
                color={task.done ? theme.text4 : theme.text}
                style={{ textDecorationLine: task.done ? 'line-through' : 'none' }}
              >
                {textOf(task.title, 300)}
              </T>
              {sub ? (
                <T size={12.5} color={overdue ? theme.danger : theme.text3}>
                  {sub}
                </T>
              ) : null}
            </View>
          </View>
        )
      })}
    </View>
  )
}
